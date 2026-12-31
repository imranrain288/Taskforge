import crypto from "crypto";
import { Prisma, PrismaClient } from "@prisma/client";

type DmmfField = Prisma.DMMF.Field;
type DmmfModel = Prisma.DMMF.Model;

interface ModelMeta {
  model: DmmfModel;
  collection: string;
  delegateName: string;
  fkFields: Set<string>;
  relations: DmmfField[];
  scalarFields: DmmfField[];
}

function generateObjectId(): string {
  const timestamp = Math.floor(Date.now() / 1000)
    .toString(16)
    .padStart(8, "0");
  const random = crypto.randomBytes(8).toString("hex");
  return timestamp + random;
}

const MODEL_META = new Map<string, ModelMeta>();

for (const model of Prisma.dmmf.datamodel.models) {
  const fkFields = new Set<string>();
  const relations: DmmfField[] = [];

  for (const field of model.fields) {
    if (field.kind === "object") {
      relations.push(field);
      if (field.relationFromFields) {
        for (const fk of field.relationFromFields) {
          fkFields.add(fk);
        }
      }
    }
  }

  const delegateName = model.name[0].toLowerCase() + model.name.slice(1);
  MODEL_META.set(model.name, {
    model,
    collection: model.dbName || model.name,
    delegateName,
    fkFields,
    relations,
    scalarFields: model.fields.filter(
      (f) => f.kind === "scalar" || f.kind === "enum"
    ),
  });
}

function toMongoValue(
  field: DmmfField,
  fkFields: Set<string>,
  value: unknown
): unknown {
  if (value === null || value === undefined) return null;

  if ((field.isId || fkFields.has(field.name)) && typeof value === "string") {
    if (/^[0-9a-fA-F]{24}$/.test(value)) {
      return { $oid: value };
    }
    return value;
  }

  if (field.type === "DateTime") {
    if (Array.isArray(value)) {
      return value.map((v) => ({
        $date: (v instanceof Date ? v : new Date(String(v))).toISOString(),
      }));
    }
    const d = value instanceof Date ? value : new Date(String(value));
    return { $date: d.toISOString() };
  }

  return value;
}

function getDefaultValue(field: DmmfField): unknown {
  if (field.isUpdatedAt) {
    return new Date();
  }
  if (!field.hasDefaultValue) {
    return field.isList ? [] : null;
  }
  const def = field.default;
  if (def && typeof def === "object" && !Array.isArray(def) && "name" in def) {
    const fnName = (def as { name: string }).name;
    if (fnName === "auto") return generateObjectId();
    if (fnName === "now") return new Date();
    if (fnName === "cuid" || fnName === "uuid") return crypto.randomUUID();
    return null;
  }
  if (Array.isArray(def)) return [...def];
  return def;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DynamicClient = Record<string, any>;

async function buildInsertDocument(
  client: PrismaClient,
  meta: ModelMeta,
  rawData: Record<string, unknown>
): Promise<{ id: string; doc: Record<string, unknown> }> {
  const dyn = client as unknown as DynamicClient;
  const data: Record<string, unknown> = { ...rawData };

  for (const rel of meta.relations) {
    const relVal = data[rel.name];
    if (
      relVal &&
      typeof relVal === "object" &&
      rel.relationFromFields &&
      rel.relationFromFields.length === 1
    ) {
      const fkField = rel.relationFromFields[0];
      const targetField = rel.relationToFields?.[0] || "id";
      const relInput = relVal as { connect?: Record<string, unknown> };
      if (relInput.connect) {
        if (relInput.connect[targetField] !== undefined) {
          data[fkField] = relInput.connect[targetField];
        } else {
          const targetMeta = MODEL_META.get(rel.type);
          if (targetMeta) {
            const targetRecord = await dyn[targetMeta.delegateName].findFirst({
              where: relInput.connect,
              select: { [targetField]: true },
            });
            data[fkField] = targetRecord ? targetRecord[targetField] : null;
          }
        }
      }
      delete data[rel.name];
    }
  }

  const doc: Record<string, unknown> = {};
  let idValue = "";

  for (const field of meta.scalarFields) {
    const dbKey = field.dbName || field.name;
    let val = data[field.name];
    if (val === undefined) {
      val = getDefaultValue(field);
    }
    if (field.isId) {
      idValue = String(val);
    }
    doc[dbKey] = toMongoValue(field, meta.fkFields, val);
  }

  return { id: idValue, doc };
}

async function buildUpdateOperator(
  client: PrismaClient,
  meta: ModelMeta,
  rawData: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const dyn = client as unknown as DynamicClient;
  const data: Record<string, unknown> = { ...rawData };

  for (const rel of meta.relations) {
    const relVal = data[rel.name];
    if (
      relVal &&
      typeof relVal === "object" &&
      rel.relationFromFields &&
      rel.relationFromFields.length === 1
    ) {
      const fkField = rel.relationFromFields[0];
      const targetField = rel.relationToFields?.[0] || "id";
      const relInput = relVal as {
        connect?: Record<string, unknown>;
        disconnect?: boolean;
      };
      if (relInput.connect) {
        if (relInput.connect[targetField] !== undefined) {
          data[fkField] = relInput.connect[targetField];
        } else {
          const targetMeta = MODEL_META.get(rel.type);
          if (targetMeta) {
            const targetRecord = await dyn[targetMeta.delegateName].findFirst({
              where: relInput.connect,
              select: { [targetField]: true },
            });
            data[fkField] = targetRecord ? targetRecord[targetField] : null;
          }
        }
      } else if (relInput.disconnect) {
        data[fkField] = null;
      }
      delete data[rel.name];
    }
  }

  const $set: Record<string, unknown> = {};
  const $inc: Record<string, number> = {};
  const $push: Record<string, unknown> = {};

  for (const field of meta.scalarFields) {
    if (field.isId) continue;
    const dbKey = field.dbName || field.name;

    if (field.isUpdatedAt && data[field.name] === undefined) {
      $set[dbKey] = { $date: new Date().toISOString() };
      continue;
    }

    if (!(field.name in data) || data[field.name] === undefined) {
      continue;
    }

    const val = data[field.name];
    if (
      val !== null &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      !(val instanceof Date) &&
      field.type !== "Json"
    ) {
      const opObj = val as Record<string, unknown>;
      if ("increment" in opObj) {
        $inc[dbKey] = Number(opObj.increment);
      } else if ("decrement" in opObj) {
        $inc[dbKey] = -Number(opObj.decrement);
      } else if ("set" in opObj) {
        $set[dbKey] = toMongoValue(field, meta.fkFields, opObj.set);
      } else if ("push" in opObj) {
        $push[dbKey] = Array.isArray(opObj.push)
          ? {
              $each: opObj.push.map((v: unknown) =>
                toMongoValue(field, meta.fkFields, v)
              ),
            }
          : toMongoValue(field, meta.fkFields, opObj.push);
      } else {
        $set[dbKey] = toMongoValue(field, meta.fkFields, val);
      }
    } else {
      $set[dbKey] = toMongoValue(field, meta.fkFields, val);
    }
  }

  const updateOp: Record<string, unknown> = {};
  if (Object.keys($set).length > 0) updateOp.$set = $set;
  if (Object.keys($inc).length > 0) updateOp.$inc = $inc;
  if (Object.keys($push).length > 0) updateOp.$push = $push;
  return updateOp;
}

async function handleReferentialActions(
  client: PrismaClient,
  parentModelName: string,
  parentIds: string[]
): Promise<void> {
  if (!parentIds.length) return;
  const dyn = client as unknown as DynamicClient;

  for (const childMeta of Array.from(MODEL_META.values())) {
    for (const rel of childMeta.relations) {
      if (
        rel.type === parentModelName &&
        rel.relationFromFields &&
        rel.relationFromFields.length === 1
      ) {
        const fkField = rel.relationFromFields[0];
        if (rel.relationOnDelete === "Cascade") {
          await dyn[childMeta.delegateName].deleteMany({
            where: { [fkField]: { in: parentIds } },
          });
        } else if (rel.relationOnDelete === "SetNull") {
          await dyn[childMeta.delegateName].updateMany({
            where: { [fkField]: { in: parentIds } },
            data: { [fkField]: null },
          });
        }
      }
    }
  }
}

async function findRecordByWhere(
  client: PrismaClient,
  delegateName: string,
  where: Record<string, unknown>,
  extraArgs: Record<string, unknown> = {}
) {
  const dyn = client as unknown as DynamicClient;
  try {
    return await dyn[delegateName].findUnique({ where, ...extraArgs });
  } catch {
    return await dyn[delegateName].findFirst({ where, ...extraArgs });
  }
}

async function executeStandaloneWrite(
  client: PrismaClient,
  params: Prisma.MiddlewareParams
): Promise<unknown> {
  if (!params.model) {
    throw new Error("Missing model in Prisma middleware params");
  }
  const meta = MODEL_META.get(params.model);
  if (!meta) {
    throw new Error(`Unknown Prisma model: ${params.model}`);
  }

  const dyn = client as unknown as DynamicClient;
  const args = (params.args || {}) as Record<string, unknown>;

  switch (params.action) {
    case "create": {
      const { id, doc } = await buildInsertDocument(
        client,
        meta,
        (args.data as Record<string, unknown>) || {}
      );
      const res = (await client.$runCommandRaw({
        insert: meta.collection,
        documents: [doc as Prisma.InputJsonObject],
      })) as {
        writeErrors?: Array<{ errmsg?: string }>;
      };

      if (res.writeErrors && res.writeErrors.length > 0) {
        throw new Error(res.writeErrors[0].errmsg || "MongoDB insert failed");
      }

      const findArgs: Record<string, unknown> = { where: { id } };
      if (args.include) findArgs.include = args.include;
      if (args.select) findArgs.select = args.select;
      return await dyn[meta.delegateName].findUnique(findArgs);
    }

    case "createMany": {
      const rawItems = args.data;
      const items = (
        Array.isArray(rawItems) ? rawItems : [rawItems]
      ) as Record<string, unknown>[];
      if (items.length === 0) return { count: 0 };

      const docs: Prisma.InputJsonObject[] = [];
      for (const item of items) {
        const { doc } = await buildInsertDocument(client, meta, item);
        docs.push(doc as Prisma.InputJsonObject);
      }

      const res = (await client.$runCommandRaw({
        insert: meta.collection,
        documents: docs,
        ordered: false,
      })) as {
        n?: number;
        writeErrors?: Array<{ errmsg?: string }>;
      };

      if (
        res.writeErrors &&
        res.writeErrors.length > 0 &&
        !args.skipDuplicates
      ) {
        throw new Error(
          res.writeErrors[0].errmsg || "MongoDB createMany failed"
        );
      }
      return { count: typeof res.n === "number" ? res.n : docs.length };
    }

    case "update": {
      const whereObj = (args.where || {}) as Record<string, unknown>;
      let targetId =
        typeof whereObj.id === "string" && Object.keys(whereObj).length === 1
          ? whereObj.id
          : null;

      if (!targetId) {
        const existing = await findRecordByWhere(
          client,
          meta.delegateName,
          whereObj,
          { select: { id: true } }
        );
        if (!existing) {
          throw new Error(`${meta.model.name} record to update not found.`);
        }
        targetId = existing.id as string;
      }

      const updateOp = await buildUpdateOperator(
        client,
        meta,
        (args.data as Record<string, unknown>) || {}
      );

      if (Object.keys(updateOp).length > 0) {
        await client.$runCommandRaw({
          findAndModify: meta.collection,
          query: { _id: { $oid: targetId } },
          update: updateOp as Prisma.InputJsonObject,
          new: true,
        });
      }

      const findArgs: Record<string, unknown> = { where: { id: targetId } };
      if (args.include) findArgs.include = args.include;
      if (args.select) findArgs.select = args.select;
      return await dyn[meta.delegateName].findUnique(findArgs);
    }

    case "updateMany": {
      const matches = (await dyn[meta.delegateName].findMany({
        where: args.where || {},
        select: { id: true },
      })) as Array<{ id: string }>;

      if (!matches || matches.length === 0) {
        return { count: 0 };
      }

      const updateOp = await buildUpdateOperator(
        client,
        meta,
        (args.data as Record<string, unknown>) || {}
      );

      if (Object.keys(updateOp).length > 0) {
        const oids = matches.map((m) => ({ $oid: m.id }));
        await client.$runCommandRaw({
          update: meta.collection,
          updates: [
            {
              q: { _id: { $in: oids } },
              u: updateOp as Prisma.InputJsonObject,
              multi: true,
            },
          ],
        });
      }

      return { count: matches.length };
    }

    case "upsert": {
      const whereObj = (args.where || {}) as Record<string, unknown>;
      const existing = await findRecordByWhere(
        client,
        meta.delegateName,
        whereObj,
        { select: { id: true } }
      );

      if (existing) {
        return await dyn[meta.delegateName].update({
          where: { id: existing.id },
          data: args.update,
          ...(args.include ? { include: args.include } : {}),
          ...(args.select ? { select: args.select } : {}),
        });
      }

      return await dyn[meta.delegateName].create({
        data: args.create,
        ...(args.include ? { include: args.include } : {}),
        ...(args.select ? { select: args.select } : {}),
      });
    }

    case "delete": {
      const whereObj = (args.where || {}) as Record<string, unknown>;
      const findExtra: Record<string, unknown> = {};
      if (args.include) findExtra.include = args.include;
      if (args.select) findExtra.select = args.select;

      const existing = await findRecordByWhere(
        client,
        meta.delegateName,
        whereObj,
        findExtra
      );
      if (!existing) {
        throw new Error(`${meta.model.name} record to delete not found.`);
      }

      let targetId = existing.id as string | undefined;
      if (!targetId) {
        const idRec = await findRecordByWhere(
          client,
          meta.delegateName,
          whereObj,
          { select: { id: true } }
        );
        targetId = idRec?.id as string;
      }

      await handleReferentialActions(client, meta.model.name, [targetId]);
      await client.$runCommandRaw({
        delete: meta.collection,
        deletes: [{ q: { _id: { $oid: targetId } }, limit: 1 }],
      });

      return existing;
    }

    case "deleteMany": {
      const matches = (await dyn[meta.delegateName].findMany({
        where: args.where || {},
        select: { id: true },
      })) as Array<{ id: string }>;

      if (!matches || matches.length === 0) {
        return { count: 0 };
      }

      const ids = matches.map((m) => m.id);
      await handleReferentialActions(client, meta.model.name, ids);
      const oids = ids.map((id) => ({ $oid: id }));

      await client.$runCommandRaw({
        delete: meta.collection,
        deletes: [{ q: { _id: { $in: oids } }, limit: 0 }],
      });

      return { count: ids.length };
    }

    default:
      throw new Error(`Unsupported standalone write action: ${params.action}`);
  }
}

const WRITE_ACTIONS = new Set<Prisma.PrismaAction>([
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
]);

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  let mongoMode: "unknown" | "standalone" | "replicaset" = "unknown";

  async function detectMongoMode(): Promise<"standalone" | "replicaset"> {
    if (mongoMode !== "unknown") return mongoMode;
    try {
      const hello = (await client.$runCommandRaw({ hello: 1 })) as {
        setName?: string;
      };
      mongoMode = hello && typeof hello.setName === "string" && hello.setName.length > 0
        ? "replicaset"
        : "standalone";
    } catch {
      mongoMode = "standalone";
    }
    return mongoMode;
  }

  client.$use(async (params, next) => {
    if (!params.model || !WRITE_ACTIONS.has(params.action)) {
      return next(params);
    }

    const mode = await detectMongoMode();
    if (mode === "standalone") {
      return executeStandaloneWrite(client, params);
    }

    try {
      return await next(params);
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string } | null;
      if (
        err &&
        (err.code === "P2031" ||
          (typeof err.message === "string" &&
            err.message.includes("replica set")))
      ) {
        mongoMode = "standalone";
        return executeStandaloneWrite(client, params);
      }
      throw error;
    }
  });

  return client;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaStandaloneReady: boolean | undefined;
};

export const db =
  globalForPrisma.prisma && globalForPrisma.prismaStandaloneReady
    ? globalForPrisma.prisma
    : createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
  globalForPrisma.prismaStandaloneReady = true;
}
