"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, SlidersHorizontal } from "lucide-react";
import { CustomFieldType } from "@prisma/client";
import { toast } from "sonner";
import {
  createCustomFieldAction,
  deleteCustomFieldAction,
} from "@/actions/issue.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface CustomFieldDefItem {
  id: string;
  name: string;
  fieldKey: string;
  fieldType: CustomFieldType;
  options: string[];
  required: boolean;
}

interface CustomFieldsDialogProps {
  projectId: string;
  projectKey: string;
  customFields: CustomFieldDefItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CustomFieldsDialog({
  projectId,
  projectKey,
  customFields,
  open,
  onOpenChange,
}: CustomFieldsDialogProps) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [fieldType, setFieldType] = React.useState<CustomFieldType>(
    CustomFieldType.TEXT
  );
  const [optionsText, setOptionsText] = React.useState("");
  const [required, setRequired] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const options =
      fieldType === CustomFieldType.SELECT
        ? optionsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const res = await createCustomFieldAction({
      projectId,
      name,
      fieldType,
      options,
      required,
    });
    setLoading(false);

    if (!res.success) {
      toast.error(res.error || "Could not create custom field.");
      return;
    }

    toast.success(res.message);
    setName("");
    setOptionsText("");
    setRequired(false);
    router.refresh();
  };

  const handleDelete = async (id: string) => {
    const res = await deleteCustomFieldAction(id);
    if (!res.success) {
      toast.error(res.error || "Failed to delete custom field.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            <span>Custom Fields for {projectKey}</span>
          </DialogTitle>
          <DialogDescription>
            Define custom Text, Number, Select, or Date fields specific to this
            project.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Existing Custom Fields */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Active Custom Fields ({customFields.length})
            </p>
            {customFields.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                No custom fields configured for this project yet.
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {customFields.map((cf) => (
                  <div
                    key={cf.id}
                    className="flex items-center justify-between px-3 py-2 text-sm"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{cf.name}</span>
                        <Badge variant="secondary" className="text-[10px]">
                          {cf.fieldType}
                        </Badge>
                        {cf.required && (
                          <Badge variant="outline" className="text-[10px]">
                            Required
                          </Badge>
                        )}
                      </div>
                      {cf.fieldType === "SELECT" && cf.options.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Options: {cf.options.join(", ")}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(cf.id)}
                      className="h-7 w-7 text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New Custom Field Form */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-lg border bg-muted/20 p-4"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Add New Custom Field
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cf-name">Field Name</Label>
                <Input
                  id="cf-name"
                  placeholder="e.g. Environment, Customer Tier"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cf-type">Field Type</Label>
                <select
                  id="cf-type"
                  value={fieldType}
                  onChange={(e) =>
                    setFieldType(e.target.value as CustomFieldType)
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value={CustomFieldType.TEXT}>Text</option>
                  <option value={CustomFieldType.NUMBER}>Number</option>
                  <option value={CustomFieldType.SELECT}>
                    Select (Dropdown)
                  </option>
                  <option value={CustomFieldType.DATE}>Date</option>
                </select>
              </div>
            </div>

            {fieldType === CustomFieldType.SELECT && (
              <div className="space-y-1.5">
                <Label htmlFor="cf-options">
                  Dropdown Options (comma-separated)
                </Label>
                <Input
                  id="cf-options"
                  placeholder="Production, Staging, Development"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>Required field when creating/editing issues</span>
              </label>

              <Button type="submit" size="sm" disabled={loading}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {loading ? "Adding..." : "Add Field"}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

