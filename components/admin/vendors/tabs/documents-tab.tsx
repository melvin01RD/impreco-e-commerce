"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AdminDocumentUploadField } from "../admin-document-upload-field";
import type { VendorTabProps } from "../vendor-detail-types";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

const DOC_HINT = "PDF, PNG, JPG or WEBP up to 10MB";

export function DocumentsTab({ form, setField, readOnly }: VendorTabProps) {
  const tp = useOfficePhrase();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tp("Verification Documents")}</CardTitle>
        <CardDescription>
          {tp("Documents submitted by the vendor during onboarding. Admins can view, replace, or upload documents on the vendor's behalf.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminDocumentUploadField
            label={tp("Business license")}
            hint={tp(DOC_HINT)}
            value={form.docBusinessLicense}
            onChange={(url) => setField("docBusinessLicense", url)}
            disabled={readOnly}
          />
          <AdminDocumentUploadField
            label={tp("Tax certificate")}
            hint={tp(DOC_HINT)}
            value={form.docTaxCertificate}
            onChange={(url) => setField("docTaxCertificate", url)}
            disabled={readOnly}
          />
          <AdminDocumentUploadField
            label={tp("Government ID")}
            hint={tp(DOC_HINT)}
            value={form.docGovernmentId}
            onChange={(url) => setField("docGovernmentId", url)}
            disabled={readOnly}
          />
          <div className="space-y-2">
            <Label htmlFor="vendor-doc-tax-id">{tp("Tax ID / VAT number")}</Label>
            <Input
              id="vendor-doc-tax-id"
              value={form.docTaxId}
              onChange={(e) => setField("docTaxId", e.target.value)}
              placeholder="e.g. 12-3456789"
              disabled={readOnly}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
