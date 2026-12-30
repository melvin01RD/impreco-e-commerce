"use client";

import {
  Plus,
  Pencil,
  Trash2,
  Archive,
  Tag,
  CheckCircle2,
  CircleOff,
  Star,
  Check,
  X,
  RotateCcw,
  ChevronsUpDown,
  Download,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DataTable,
  ProductCell,
  StatusCell,
  NumberCell,
  type DataTableColumn,
  type DataTableTab,
  type DataTableAction,
  type DataTableBulkAction,
} from "@/components/ui/data-table";
import { toast } from "@/components/ui/toast-notification";
import { Badge } from "@/components/ui/badge";
import { useRouter } from "@/hooks/use-locale-navigation";
import { useState, useCallback, useMemo } from "react";
import { useListNavigation } from "@/hooks/use-list-navigation";
import { useCsvImportExport } from "@/hooks/use-csv-import-export";
import { apiClient } from "@/lib/api/client";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { buildAdminCommerceTableHeader } from "@/components/admin/admin-commerce-table-header";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

interface Brand {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  logo?: string;
  website?: string;
  isActive: boolean;
  featured?: boolean;
  productCount?: number;
  ownerVendorId?: string | null;
  approvalStatus?: "approved" | "pending" | "rejected";
  deletedAt?: string | null;
}

interface BrandsDataTableProps {
  locale: string;
  /** Rows for the current query string, fetched by the page. */
  data: Brand[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function BrandsDataTable({
  locale,
  data,
  pagination,
}: BrandsDataTableProps) {
  const tp = useOfficePhrase();
  const t = useTranslations();
  const router = useRouter();
  const { confirm } = useConfirmation();

  const [selectedBrands, setSelectedBrands] = useState<Brand[]>([]);

  const list = useListNavigation<Brand>({
    items: data,
    pagination,
    // The "products" column sorts by the productCount field server-side.
    defaultSortBy: "name",
    defaultSortOrder: "asc",
  });

  const csv = useCsvImportExport({
    endpoint: "/api/admin/brands/import-export",
    noun: "brands",
    onImported: list.refetch,
  });

  const handleArchive = useCallback(
    async (brand: Brand) => {
      const confirmed = await confirm({
        title: tp("Archive brand"),
        description: tp("Archive \"{name}\"? It will be hidden from the storefront and product filters. Products keep their reference and the brand can be restored later.", { name: brand.name }),
        confirmText: tp("Archive"),
        cancelText: tp("Cancel"),
        variant: "destructive",
      });

      if (!confirmed) return;

      try {
        await apiClient.delete(`/api/brands/${brand._id}`);
        toast.success(tp("Brand archived"));
        list.refetch();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : tp("Failed to archive brand"),
        );
      }
    },
    [confirm, list],
  );

  const handlePermanentDelete = useCallback(
    async (brand: Brand) => {
      const confirmed = await confirm({
        title: tp("Permanently delete brand"),
        description: tp("Permanently delete \"{name}\"? This cannot be undone. Products using this brand will keep the product, but the brand field will be cleared.", { name: brand.name }),
        confirmText: tp("Delete permanently"),
        cancelText: tp("Cancel"),
        variant: "destructive",
      });

      if (!confirmed) return;

      try {
        await apiClient.delete(`/api/brands/${brand._id}?permanent=true`);
        toast.success(tp("Brand permanently deleted"));
        list.refetch();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : tp("Failed to delete brand"),
        );
      }
    },
    [confirm, list],
  );

  const handleModeration = useCallback(
    async (brand: Brand, approvalStatus: "approved" | "rejected") => {
      if (approvalStatus === "rejected") {
        const confirmed = await confirm({
          title: tp("Reject brand"),
          description: tp("Reject \"{name}\"? The vendor will see it was rejected and it stays hidden from the storefront.", { name: brand.name }),
          confirmText: tp("Reject"),
          cancelText: tp("Cancel"),
          variant: "destructive",
        });
        if (!confirmed) return;
      }

      try {
        await apiClient.put(`/api/brands/${brand._id}`, { approvalStatus });
        toast.success(
          approvalStatus === "approved" ? tp("Brand approved") : tp("Brand rejected"),
        );
        list.refetch();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : tp("Failed to update brand"),
        );
      }
    },
    [confirm, list],
  );

  const handleRestore = useCallback(
    async (brand: Brand) => {
      try {
        await apiClient.put(`/api/brands/${brand._id}`, { restore: true });
        toast.success(tp("Brand restored"));
        list.refetch();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : tp("Failed to restore brand"),
        );
      }
    },
    [list],
  );

  const handleBulkArchive = useCallback(
    async (items: Brand[]) => {
      const confirmed = await confirm({
        title: tp("Archive brands"),
        description: tp("Archive {count} brands? They will be hidden from the storefront but can be restored later.", { count: items.length }),
        confirmText: tp("Archive"),
        cancelText: tp("Cancel"),
        variant: "destructive",
      });

      if (!confirmed) return;

      try {
        await Promise.all(
          items.map((brand) => apiClient.delete(`/api/brands/${brand._id}`)),
        );
        toast.success(tp("{count} brands archived", { count: items.length }));
        setSelectedBrands([]);
        list.refetch();
      } catch {
        toast.error(tp("Failed to archive brands"));
      }
    },
    [confirm, list],
  );

  const handleBulkPermanentDelete = useCallback(
    async (items: Brand[]) => {
      const confirmed = await confirm({
        title: tp("Permanently delete brands"),
        description: tp("Permanently delete {count} brands? This cannot be undone. Products using these brands will keep the product, but the brand field will be cleared.", { count: items.length }),
        confirmText: tp("Delete permanently"),
        cancelText: tp("Cancel"),
        variant: "destructive",
      });

      if (!confirmed) return;

      try {
        const results = await Promise.allSettled(
          items.map((brand) =>
            apiClient.delete(`/api/brands/${brand._id}?permanent=true`),
          ),
        );
        const successCount = results.filter(
          (result) => result.status === "fulfilled",
        ).length;
        const failCount = items.length - successCount;

        setSelectedBrands([]);
        list.refetch();

        if (successCount > 0) {
          toast.success(tp("{successCount} brands permanently deleted", { successCount }));
        }
        if (failCount > 0) {
          toast.error(tp("{failCount} brands could not be deleted", { failCount }));
        }
      } catch {
        toast.error(tp("Failed to delete brands"));
      }
    },
    [confirm, list],
  );

  const handleBulkStatusUpdate = useCallback(
    async (items: Brand[], isActive: boolean) => {
      const results = await Promise.allSettled(
        items.map((brand) =>
          apiClient.put(`/api/brands/${brand._id}`, { isActive }),
        ),
      );

      const successCount = results.filter(
        (result) => result.status === "fulfilled",
      ).length;
      const failCount = items.length - successCount;

      setSelectedBrands([]);
      list.refetch();

      if (successCount > 0) {
        toast.success(tp("{successCount} brands updated", { successCount }));
      }
      if (failCount > 0) {
        toast.error(tp("{failCount} brands could not be updated", { failCount }));
      }
    },
    [list],
  );

  const handleFeaturedUpdate = useCallback(
    async (brand: Brand, featured: boolean) => {
      try {
        await apiClient.put(`/api/brands/${brand._id}`, { featured });
        toast.success(
          featured ? tp("Brand marked as featured") : tp("Brand removed from featured"),
        );
        list.refetch();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : tp("Failed to update brand"),
        );
      }
    },
    [list],
  );

  const handleBulkFeaturedUpdate = useCallback(
    async (items: Brand[], featured: boolean) => {
      const results = await Promise.allSettled(
        items.map((brand) =>
          apiClient.put(`/api/brands/${brand._id}`, { featured }),
        ),
      );

      const successCount = results.filter(
        (result) => result.status === "fulfilled",
      ).length;
      const failCount = items.length - successCount;

      setSelectedBrands([]);
      list.refetch();

      if (successCount > 0) {
        toast.success(
          featured
            ? tp("{successCount} brands marked as featured", { successCount })
            : tp("{successCount} brands removed from featured", { successCount }),
        );
      }
      if (failCount > 0) {
        toast.error(tp("{failCount} brands could not be updated", { failCount }));
      }
    },
    [list],
  );

  const columns = useMemo<DataTableColumn<Brand>[]>(
    () => [
      {
        id: "brand",
        header: tp("Brand"),
        cell: (row) => (
          <ProductCell
            image={row.logo}
            title={row.name}
            subtitle={`/${row.slug}`}
            href={`/admin/brands/${row._id}/edit`}
          />
        ),
        className: "w-[420px]",
      },
      {
        id: "products",
        header: tp("Products"),
        cell: (row) => <NumberCell value={row.productCount ?? 0} />,
        className: "w-[90px]",
      },
      {
        id: "owner",
        header: tp("Source"),
        cell: (row) =>
          row.ownerVendorId ? (
            <Badge variant="outline">{tp("Vendor")}</Badge>
          ) : (
            <span className="text-sm text-muted-foreground">{tp("Official")}</span>
          ),
        className: "w-[110px]",
      },
      {
        id: "approval",
        header: tp("Approval"),
        cell: (row) => {
          if (row.deletedAt) {
            return <Badge variant="outline">{tp("Archived")}</Badge>;
          }
          if (row.approvalStatus === "pending") {
            return <Badge variant="secondary">{tp("Pending")}</Badge>;
          }
          if (row.approvalStatus === "rejected") {
            return <Badge variant="destructive">{tp("Rejected")}</Badge>;
          }
          return (
            <Badge variant="default" className="gap-1">
              <Check className="h-3 w-3" />
              {tp("Approved")}
            </Badge>
          );
        },
        className: "w-[130px]",
      },
      {
        id: "status",
        header: tp("Status"),
        cell: (row) => (
          <StatusCell status={row.isActive ? "active" : "inactive"} />
        ),
        className: "w-[110px]",
      },
    ],
    [locale],
  );

  const tabs = useMemo<DataTableTab[]>(
    () => [
      { id: "all", label: tp("All") },
      { id: "pending", label: tp("Pending") },
      { id: "active", label: tp("Active") },
      { id: "featured", label: tp("Featured") },
      { id: "inactive", label: tp("Inactive") },
      { id: "rejected", label: tp("Rejected") },
      { id: "archived", label: tp("Archived") },
    ],
    [],
  );

  const tableHeader = useMemo(
    () =>
      buildAdminCommerceTableHeader({
        title: tp("Brands"),
        addAction: {
          id: "add",
          label: tp("Add brand"),
          href: "/admin/brands/new",
          icon: <Plus className="h-4 w-4" />,
          variant: "default",
        },
        importExportAction: {
          id: "import-export",
          label: t("admin.productsDataTable.actions.importExport"),
          icon: <ChevronsUpDown className="h-4 w-4" />,
          variant: "outline",
          items: [
            {
              id: "toolbar-import",
              label: tp("Import CSV"),
              icon: <Upload className="h-4 w-4" />,
              onClick: csv.openFilePicker,
              disabled: csv.isImporting,
            },
            {
              id: "toolbar-export",
              label: tp("Export"),
              icon: <Download className="h-4 w-4" />,
              onClick: csv.exportCsv,
              disabled: csv.isExporting,
            },
          ],
        },
      }),
    [
      csv.exportCsv,
      csv.isExporting,
      csv.isImporting,
      csv.openFilePicker,
      locale,
      t,
    ],
  );

  const bulkActions = useMemo<DataTableBulkAction<Brand>[]>(
    () => [
      {
        id: "activate",
        label: tp("Set active"),
        icon: <CheckCircle2 className="h-4 w-4" />,
        variant: "outline",
        onClick: (items) => handleBulkStatusUpdate(items, true),
      },
      {
        id: "deactivate",
        label: tp("Set inactive"),
        icon: <CircleOff className="h-4 w-4" />,
        variant: "outline",
        onClick: (items) => handleBulkStatusUpdate(items, false),
      },
      {
        id: "mark-featured",
        label: tp("Mark featured"),
        icon: <Star className="h-4 w-4" />,
        variant: "outline",
        onClick: (items) => handleBulkFeaturedUpdate(items, true),
      },
      {
        id: "remove-featured",
        label: tp("Remove featured"),
        icon: <CircleOff className="h-4 w-4" />,
        variant: "outline",
        onClick: (items) => handleBulkFeaturedUpdate(items, false),
      },
      {
        id: "archive",
        label: tp("Archive"),
        icon: <Archive className="h-4 w-4" />,
        variant: "destructive",
        onClick: handleBulkArchive,
      },
      {
        id: "delete",
        label: tp("Delete permanently"),
        icon: <Trash2 className="h-4 w-4" />,
        variant: "destructive",
        onClick: handleBulkPermanentDelete,
      },
    ],
    [
      handleBulkArchive,
      handleBulkFeaturedUpdate,
      handleBulkPermanentDelete,
      handleBulkStatusUpdate,
    ],
  );

  const rowActions = useCallback(
    (row: Brand): DataTableAction[] => {
      // Archived brands only offer restore.
      if (row.deletedAt) {
        return [
          {
            id: "restore",
            label: tp("Restore"),
            icon: <RotateCcw className="h-4 w-4" />,
            onClick: () => handleRestore(row),
          },
          {
            id: "delete",
            label: tp("Delete permanently"),
            icon: <Trash2 className="h-4 w-4" />,
            variant: "destructive",
            onClick: () => handlePermanentDelete(row),
          },
        ];
      }

      const actions: DataTableAction[] = [];

      // Moderation shortcuts for vendor-submitted brands awaiting review.
      if (row.approvalStatus === "pending" || row.approvalStatus === "rejected") {
        actions.push({
          id: "approve",
          label: tp("Approve"),
          icon: <Check className="h-4 w-4" />,
          onClick: () => handleModeration(row, "approved"),
        });
      }
      if (row.approvalStatus === "pending") {
        actions.push({
          id: "reject",
          label: tp("Reject"),
          icon: <X className="h-4 w-4" />,
          variant: "destructive",
          onClick: () => handleModeration(row, "rejected"),
        });
      }

      actions.push(
        {
          id: "edit",
          label: tp("Edit"),
          icon: <Pencil className="h-4 w-4" />,
          href: `/admin/brands/${row._id}/edit`,
        },
        {
          id: row.featured ? "remove-featured" : "mark-featured",
          label: row.featured ? tp("Remove featured") : tp("Mark featured"),
          icon: (
            <Star
              className={
                row.featured ? "h-4 w-4 fill-current text-amber-500" : "h-4 w-4"
              }
            />
          ),
          onClick: () => handleFeaturedUpdate(row, !row.featured),
        },
        {
          id: "archive",
          label: tp("Archive"),
          icon: <Archive className="h-4 w-4" />,
          variant: "destructive",
          onClick: () => handleArchive(row),
        },
        {
          id: "delete",
          label: tp("Delete permanently"),
          icon: <Trash2 className="h-4 w-4" />,
          variant: "destructive",
          onClick: () => handlePermanentDelete(row),
        },
      );

      return actions;
    },
    [
      locale,
      handleArchive,
      handleFeaturedUpdate,
      handleModeration,
      handlePermanentDelete,
      handleRestore,
    ],
  );

  return (
    <>
      <input
        id={csv.fileInputId}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label={tp("Import brands from a CSV file")}
        onChange={csv.handleFileChange}
      />
      <DataTable
        data={list.items}
        columns={columns}
        keyField="_id"
        isLoading={list.isLoading}
        loadingMode="rows"
        title={tableHeader.title}
        tabs={tabs}
        activeTab={list.activeTab}
        onTabChange={list.handleTabChange}
        actions={tableHeader.actions}
        selectable
        selectedItems={selectedBrands}
        onSelectionChange={setSelectedBrands}
        bulkActions={bulkActions}
        searchable
        searchPlaceholder={tp("Search brands...")}
        searchValue={list.search}
        onSearchChange={list.handleSearchChange}
        toolbarActions={tableHeader.toolbarActions}
        toolbarLayout={tableHeader.toolbarLayout}
        tabsVariant={tableHeader.tabsVariant}
        filtersVariant={tableHeader.filtersVariant}
        appearance={tableHeader.appearance}
        stackedTopControls={tableHeader.stackedTopControls}
        showToolbarSortButton={tableHeader.showToolbarSortButton}
        sortColumn={list.sortBy}
        sortDirection={list.sortOrder}
        onSortChange={list.handleSortChange}
        pagination={list.pagination}
        onPageChange={list.handlePageChange}
        onPageSizeChange={list.handlePageSizeChange}
        rowActions={rowActions}
        rowActionsHeader="Actions"
        rowActionsVariant="inline"
        onRowClick={(row) =>
          router.push(`/admin/brands/${row._id}/edit`)
        }
        emptyMessage={tp("No brands found. Create your first brand to get started.")}
        emptyIcon={<Tag className="h-8 w-8" />}
      />
    </>
  );
}
