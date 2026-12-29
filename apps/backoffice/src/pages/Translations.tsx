import { useBackofficeLocale, useUiText } from "../i18n/ui";
import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { translationsApi, type Translation } from "../services/api";
import { Button } from "../components/ui/Button";
import { InputControl, SelectControl, TextareaControl } from "@fitvibe/ui";

const TranslationsPage: React.FC = () => {
  const [search, setSearch] = useState("");
  const [keyPath, setKeyPath] = useState("");
  const [language, setLanguage] = useState<string>("");
  const [namespace, setNamespace] = useState<string>("");
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [showArchivedByKey, setShowArchivedByKey] = useState<Record<string, boolean>>({});
  const [editingKey, setEditingKey] = useState<{ namespace: string; key_path: string } | null>(
    null,
  );
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [newTranslation, setNewTranslation] = useState<{
    namespace: string;
    key_path: string;
    language: string;
    value: string;
  }>({
    namespace: "",
    key_path: "",
    language: "",
    value: "",
  });

  const queryClient = useQueryClient();
  const limit = 50;

  const { data, isLoading } = useQuery({
    queryKey: ["translations", search, keyPath, namespace],
    queryFn: async () => {
      const pageLimit = 500;
      const baseParams = {
        search: search || undefined,
        keyPath: keyPath || undefined,
        namespace: namespace || undefined,
        activeOnly: undefined, // only active translations in the list
        limit: pageLimit,
      };
      const firstPage = await translationsApi.list({ ...baseParams, offset: 0 });
      const allTranslations = [...firstPage.data];
      let offset = firstPage.pagination.limit;
      const total = firstPage.pagination.total;

      while (offset < total) {
        const nextPage = await translationsApi.list({ ...baseParams, offset });
        allTranslations.push(...nextPage.data);
        offset += nextPage.pagination.limit;
      }

      return {
        data: allTranslations,
        pagination: {
          total,
          limit: pageLimit,
          offset: 0,
        },
      };
    },
  });

  const { data: translationMetadata } = useQuery({
    queryKey: ["translations", "metadata"],
    queryFn: () => translationsApi.metadata(),
  });

  const { data: namespaceUpdates } = useQuery({
    queryKey: ["translations", "namespace-updates"],
    queryFn: () => translationsApi.namespaceUpdates(),
  });

  const languages = useMemo(() => translationMetadata?.data.languages ?? [], [translationMetadata]);
  const namespaces = useMemo(
    () => translationMetadata?.data.namespaces ?? [],
    [translationMetadata],
  );

  useEffect(() => {
    if (languages.length > 0 && !newTranslation.language) {
      setNewTranslation((prev) => ({ ...prev, language: languages[0] }));
    }
  }, [languages, newTranslation.language]);

  useEffect(() => {
    if (namespaces.length > 0 && !newTranslation.namespace) {
      setNewTranslation((prev) => ({ ...prev, namespace: namespaces[0] }));
    }
  }, [namespaces, newTranslation.namespace]);

  const latestUpdateByNamespace = useMemo(() => {
    const updates: Record<string, string | null> = {};
    namespaceUpdates?.data.forEach((item) => {
      updates[item.namespace] = item.updated_at;
    });
    return updates;
  }, [namespaceUpdates]);

  const namespacesForUpdates = useMemo(() => {
    if (namespaces.length > 0) {
      return namespaces;
    }
    return Object.keys(latestUpdateByNamespace);
  }, [latestUpdateByNamespace, namespaces]);

  const locale = useBackofficeLocale();
  const t = useUiText();
  const languageDisplayNames = useMemo(() => {
    if (typeof Intl !== "undefined" && "DisplayNames" in Intl) {
      return new Intl.DisplayNames([locale], { type: "language" });
    }
    return null;
  }, [locale]);

  const getLanguageLabel = (code: string) => {
    const label = languageDisplayNames?.of(code);
    return label || code;
  };

  const groupedTranslations = useMemo(() => {
    const translations = data?.data ?? [];
    const grouped = new Map<
      string,
      { namespace: string; key_path: string; translations: Translation[] }
    >();

    translations.forEach((trans) => {
      const key = `${trans.namespace}::${trans.key_path}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.translations.push(trans);
      } else {
        grouped.set(key, {
          namespace: trans.namespace,
          key_path: trans.key_path,
          translations: [trans],
        });
      }
    });

    const groups = Array.from(grouped.values()).map((group) => {
      const activeByLanguage = new Map<string, Translation>();
      const deletedByLanguage = new Map<string, Translation>();

      group.translations.forEach((trans) => {
        if (trans.deleted_at) {
          if (!deletedByLanguage.has(trans.language)) {
            deletedByLanguage.set(trans.language, trans);
          }
        } else if (!activeByLanguage.has(trans.language)) {
          activeByLanguage.set(trans.language, trans);
        }
      });

      const displayLanguage =
        (activeByLanguage.has("en") && "en") ||
        languages.find((lang) => activeByLanguage.has(lang)) ||
        Array.from(activeByLanguage.keys())[0] ||
        Array.from(deletedByLanguage.keys())[0];

      let displayTranslation = displayLanguage ? activeByLanguage.get(displayLanguage) : undefined;

      if (!displayTranslation) {
        const firstDeletedLanguage = languages.find((lang) => deletedByLanguage.has(lang));
        const deletedFallback =
          (displayLanguage && deletedByLanguage.get(displayLanguage)) ||
          deletedByLanguage.get("en") ||
          (firstDeletedLanguage ? deletedByLanguage.get(firstDeletedLanguage) : undefined) ||
          group.translations[0];
        displayTranslation = deletedFallback;
      }

      const isArchived = activeByLanguage.size === 0;
      const isIncomplete =
        languages.length > 0 && languages.some((lang) => !activeByLanguage.has(lang));

      return {
        namespace: group.namespace,
        key_path: group.key_path,
        translations: group.translations,
        activeByLanguage,
        deletedByLanguage,
        displayLanguage,
        displayTranslation,
        isArchived,
        isIncomplete,
      };
    });

    return groups;
  }, [data, languages]);

  const filteredTranslations = useMemo(() => {
    const filtered = groupedTranslations.filter((group) => {
      if (showIncompleteOnly && !group.isIncomplete) {
        return false;
      }
      if (language) {
        if (!group.activeByLanguage.has(language)) {
          return false;
        }
      }
      return true;
    });

    return filtered.sort((a, b) => {
      const aKey = `${a.namespace}.${a.key_path}`;
      const bKey = `${b.namespace}.${b.key_path}`;
      return aKey.localeCompare(bKey);
    });
  }, [groupedTranslations, language, showIncompleteOnly]);

  const pagedTranslations = useMemo(() => {
    const start = page * limit;
    return filteredTranslations.slice(start, start + limit);
  }, [filteredTranslations, page, limit]);

  useEffect(() => {
    if (page > 0 && page * limit >= filteredTranslations.length) {
      setPage(0);
    }
  }, [filteredTranslations, page, limit]);

  // Fetch all language versions when editing a key (including deleted ones)
  const { data: editingTranslations } = useQuery({
    queryKey: ["translations", "edit", editingKey?.namespace, editingKey?.key_path],
    queryFn: async () => {
      if (!editingKey) {
        return null;
      }
      // Fetch all translations for this namespace (no language filter, including deleted)
      const response = await translationsApi.list({
        namespace: editingKey.namespace,
        activeOnly: false, // Include deleted translations
        limit: 1000, // Get enough to find all language versions
      });
      // Filter to only exact matches for this key_path
      const filtered = response.data.filter(
        (t) => t.namespace === editingKey.namespace && t.key_path === editingKey.key_path,
      );
      return { data: filtered };
    },
    enabled: !!editingKey,
  });

  //const updateMutation = useMutation({
  //  mutationFn: ({ trans, value }: { trans: Translation; value: string }) =>
  //    translationsApi.update(trans.language, trans.namespace, trans.key_path, { value }),
  //  onSuccess: () => {
  //    queryClient.invalidateQueries({ queryKey: ["translations"] });
  //  },
  //});

  const bulkUpdateMutation = useMutation({
    mutationFn: async (updates: Array<{ language: string; value: string }>) => {
      if (!editingKey) {
        return;
      }
      const promises = updates.map(async (update) => {
        const existing = editingTranslations?.data.find(
          (t) =>
            t.language === update.language &&
            t.namespace === editingKey.namespace &&
            t.key_path === editingKey.key_path,
        );
        // If there's an active translation, update it (creates new version)
        if (existing && !existing.deleted_at) {
          return translationsApi.update(
            update.language,
            editingKey.namespace,
            editingKey.key_path,
            {
              value: update.value,
            },
          );
        } else {
          // If no translation exists or it's deleted, create a new one
          // The backend will handle restoring deleted translations
          return translationsApi.create({
            namespace: editingKey.namespace,
            key_path: editingKey.key_path,
            language: update.language,
            value: update.value,
          });
        }
      });
      await Promise.all(promises);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["translations"] });
      setEditingKey(null);
      setEditValues({});
    },
  });

  const createMutation = useMutation({
    mutationFn: () => translationsApi.create(newTranslation),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["translations"] });
      setShowCreate(false);
      setNewTranslation({ namespace: "common", key_path: "", language: "en", value: "" });
    },
  });

  const handleEdit = (target: { namespace: string; key_path: string }) => {
    setEditingKey({ namespace: target.namespace, key_path: target.key_path });
  };

  // Update edit values when editing translations are loaded
  useEffect(() => {
    if (editingKey && editingTranslations?.data) {
      const values: Record<string, string> = {};
      editingTranslations.data.forEach((t) => {
        if (t.namespace === editingKey.namespace && t.key_path === editingKey.key_path) {
          if (!t.deleted_at) {
            values[t.language] = t.value;
          }
        }
      });
      setEditValues(values);
    }
  }, [editingKey, editingTranslations]);

  const handleSave = () => {
    if (!editingKey) {
      return;
    }
    const updates = Object.entries(editValues)
      .filter(([_, value]) => value.trim() !== "")
      .map(([language, value]) => ({ language, value }));
    if (updates.length > 0) {
      bulkUpdateMutation.mutate(updates);
    }
  };

  const handleCancelEdit = () => {
    setEditingKey(null);
    setEditValues({});
    setExpandedKeys({});
    setShowArchivedByKey({});
  };

  return (
    <div>
      <h1 className="admin-page-title">{t("translations.title")}</h1>

      <div
        style={{
          marginBottom: "var(--space-lg)",
          padding: "var(--space-sm) var(--space-md)",
          border: "var(--control-border-width) solid var(--color-border)",
          borderRadius: "var(--radius-sm)",
          background: "var(--color-surface)",
        }}
      >
        <div
          style={{
            color: "var(--color-text-primary)",
            fontWeight: "var(--font-weight-semibold)",
            marginBottom: "var(--space-xs)",
          }}
        >
          {t("translations.latest")}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-xs)",
            color: "var(--color-text-primary)",
          }}
        >
          {namespacesForUpdates.map((ns) => (
            <span key={ns} style={{ fontSize: "var(--type-body-size)" }}>
              {ns}:{" "}
              {latestUpdateByNamespace[ns]
                ? new Date(latestUpdateByNamespace[ns]).toLocaleString(locale, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "-"}
            </span>
          ))}
        </div>
      </div>

      <div
        style={{
          marginBottom: "var(--space-xl)",
          display: "flex",
          gap: "var(--space-md)",
          flexWrap: "wrap",
        }}
      >
        <InputControl
          type="search"
          aria-label={t("translations.search")}
          placeholder={t("translations.searchPlaceholder")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          style={{ flex: "1", minWidth: "var(--admin-field-width-sm)" }}
        />
        <InputControl
          type="search"
          aria-label={t("translations.keyFilter")}
          placeholder={t("translations.keyPlaceholder")}
          value={keyPath}
          onChange={(e) => {
            setKeyPath(e.target.value);
            setPage(0);
          }}
          style={{ minWidth: "var(--admin-field-width-sm)" }}
        />
        <SelectControl
          aria-label={t("translations.filterLanguage")}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            setPage(0);
          }}
          style={{ width: "var(--admin-column-lg)" }}
        >
          <option value="">{t("translations.allLanguages")}</option>
          {languages.map((lang) => (
            <option key={lang} value={lang}>
              {getLanguageLabel(lang)}
            </option>
          ))}
        </SelectControl>
        <SelectControl
          aria-label={t("translations.filterNamespace")}
          value={namespace}
          onChange={(e) => {
            setNamespace(e.target.value);
            setPage(0);
          }}
          style={{ width: "var(--admin-column-lg)" }}
        >
          <option value="">{t("translations.allNamespaces")}</option>
          {namespaces.map((ns) => (
            <option key={ns} value={ns}>
              {ns}
            </option>
          ))}
        </SelectControl>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-xs)",
            color: "var(--color-text-primary)",
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={showIncompleteOnly}
            onChange={(e) => {
              setShowIncompleteOnly(e.target.checked);
              setPage(0);
            }}
            style={{ cursor: "pointer" }}
          />
          {t("translations.incomplete")}
        </label>
        <Button type="button" variant="primary" onClick={() => setShowCreate(true)}>
          {t("translations.createNew")}
        </Button>
      </div>

      {showCreate && (
        <div
          style={{
            background: "var(--color-surface)",
            padding: "var(--space-lg)",
            borderRadius: "var(--radius-sm)",
            marginBottom: "var(--space-xl)",
            border: "var(--control-border-width) solid var(--color-border)",
          }}
        >
          <h3 style={{ color: "var(--color-text-primary)", marginBottom: "var(--space-md)" }}>
            {t("translations.createTranslation")}
          </h3>
          <div
            style={{
              display: "grid",
              gap: "var(--space-md)",
              gridTemplateColumns: "repeat(auto-fit, minmax(var(--admin-field-width-sm), 1fr))",
            }}
          >
            <div>
              <label className="admin-form-label--compact">{t("translations.namespace")}</label>
              <SelectControl
                value={newTranslation.namespace}
                onChange={(e) =>
                  setNewTranslation({ ...newTranslation, namespace: e.target.value })
                }
              >
                {namespaces.map((ns) => (
                  <option key={ns} value={ns}>
                    {ns}
                  </option>
                ))}
              </SelectControl>
            </div>
            <div>
              <label className="admin-form-label--compact">{t("translations.language")}</label>
              <SelectControl
                value={newTranslation.language}
                onChange={(e) => setNewTranslation({ ...newTranslation, language: e.target.value })}
              >
                {languages.map((lang) => (
                  <option key={lang} value={lang}>
                    {getLanguageLabel(lang)}
                  </option>
                ))}
              </SelectControl>
            </div>
          </div>
          <div style={{ marginTop: "var(--space-md)" }}>
            <label className="admin-form-label--compact">{t("translations.keyPath")}</label>
            <InputControl
              type="text"
              placeholder={t("translations.keyExample")}
              value={newTranslation.key_path}
              onChange={(e) => setNewTranslation({ ...newTranslation, key_path: e.target.value })}
            />
          </div>
          <div style={{ marginTop: "var(--space-md)" }}>
            <label className="admin-form-label--compact">{t("translations.value")}</label>
            <TextareaControl
              placeholder={t("translations.valuePlaceholder")}
              value={newTranslation.value}
              onChange={(e) => setNewTranslation({ ...newTranslation, value: e.target.value })}
              rows={3}
            />
          </div>
          <div style={{ display: "flex", gap: "var(--space-md)" }}>
            <Button
              type="button"
              variant="primary"
              onClick={() => createMutation.mutate()}
              disabled={createMutation.isPending}
              isLoading={createMutation.isPending}
            >
              {t("translations.create")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowCreate(false);
                setNewTranslation({
                  namespace: namespaces[0] ?? "",
                  key_path: "",
                  language: languages[0] ?? "",
                  value: "",
                });
              }}
              style={{ border: "var(--control-border-width) solid var(--color-border)" }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}

      {editingKey && editingTranslations && (
        <div
          style={{
            background: "var(--color-surface)",
            padding: "var(--space-lg)",
            borderRadius: "var(--radius-sm)",
            marginBottom: "var(--space-xl)",
            border: "var(--control-strong-border-width) solid var(--color-accent)",
          }}
        >
          <h3 style={{ color: "var(--color-text-primary)", marginBottom: "var(--space-md)" }}>
            {t("translations.editingKey", {
              key: `${editingKey.namespace}.${editingKey.key_path}`,
            })}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-md)" }}>
            {languages.map((lang) => (
              <div key={lang}>
                <label
                  style={{
                    display: "block",
                    marginBottom: "var(--space-xs)",
                    fontSize: "var(--type-supporting-size)",
                    color: "var(--color-text-primary)",
                    fontWeight: "var(--font-weight-control-large)",
                  }}
                >
                  {getLanguageLabel(lang)}
                </label>
                <TextareaControl
                  value={editValues[lang] || ""}
                  onChange={(e) => setEditValues({ ...editValues, [lang]: e.target.value })}
                  placeholder={t("translations.forLanguage", { language: getLanguageLabel(lang) })}
                  rows={2}
                />
              </div>
            ))}
            <div style={{ display: "flex", gap: "var(--space-md)", marginTop: "var(--space-xs)" }}>
              <Button
                type="button"
                variant="primary"
                onClick={handleSave}
                disabled={bulkUpdateMutation.isPending}
                isLoading={bulkUpdateMutation.isPending}
              >
                {t("translations.saveAll")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleCancelEdit}
                style={{ border: "var(--control-border-width) solid var(--color-border)" }}
              >
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <div style={{ color: "var(--color-text-primary)" }}>{t("common.loading")}</div>
      ) : (
        <>
          <div
            style={{
              background: "var(--color-surface)",
              borderRadius: "var(--radius-sm)",
              overflow: "hidden",
              border: "var(--control-border-width) solid var(--color-border)",
              overflowX: "auto",
            }}
          >
            <table
              className="data-table data-table--padded data-table--lined data-table--headed data-table--compact"
              style={{ minWidth: "var(--admin-table-width-lg)" }}
            >
              <thead>
                <tr>
                  <th style={{ width: "var(--admin-column-sm)" }}>{t("translations.status")}</th>
                  <th style={{ width: "var(--admin-column-md)" }}>{t("translations.namespace")}</th>
                  <th style={{ minWidth: "var(--admin-column-lg)" }}>
                    {t("translations.keyPath")}
                  </th>
                  <th style={{ minWidth: "var(--admin-field-width-sm)" }}>
                    {t("translations.term")}
                  </th>
                  <th style={{ whiteSpace: "nowrap", width: "var(--admin-column-lg)" }}>
                    {t("translations.createdAt")}
                  </th>
                  <th style={{ whiteSpace: "nowrap", width: "var(--admin-column-lg)" }}>
                    {t("translations.updatedAt")}
                  </th>
                  <th
                    style={{
                      position: "sticky",
                      right: 0,
                      background: "var(--color-surface-muted)",
                      zIndex: 10,
                      minWidth: "var(--admin-column-lg)",
                      width: "var(--admin-column-lg)",
                    }}
                  >
                    {t("translations.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedTranslations.map((group) => {
                  const rowKey = `${group.namespace}::${group.key_path}`;
                  const isEditingThisKey =
                    editingKey?.namespace === group.namespace &&
                    editingKey?.key_path === group.key_path;
                  const isDeleted = group.isArchived;
                  const isExpanded = !!expandedKeys[rowKey];
                  const displayValue = group.displayTranslation?.value || "-";
                  const displayLanguage = group.displayLanguage;
                  const showArchivedForKey = !!showArchivedByKey[rowKey];
                  const handleRowClick = () => {
                    if (isExpanded) {
                      setExpandedKeys({});
                      setEditingKey(null);
                      setShowArchivedByKey({});
                      return;
                    }
                    handleEdit({ namespace: group.namespace, key_path: group.key_path });
                    setExpandedKeys({ [rowKey]: true });
                    setShowArchivedByKey({});
                  };
                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        onClick={handleRowClick}
                        style={{
                          background: isEditingThisKey
                            ? "var(--color-accent-muted)"
                            : isDeleted
                              ? "var(--color-danger-bg)"
                              : "var(--color-surface)",
                          opacity: isDeleted ? "var(--opacity-subtle)" : "var(--opacity-full)",
                          cursor: "pointer",
                        }}
                      >
                        <td>
                          <div
                            style={{
                              width: "var(--avatar-status-dot-sm)",
                              height: "var(--avatar-status-dot-sm)",
                              borderRadius: "var(--radius-full)",
                              background: group.isIncomplete
                                ? "var(--color-danger)"
                                : "var(--color-success)",
                            }}
                          />
                        </td>
                        <td>{group.namespace}</td>
                        <td
                          style={{
                            fontFamily: "var(--font-family-body)",
                            fontSize: "var(--type-supporting-size)",
                          }}
                        >
                          {group.key_path}
                        </td>
                        <td>
                          <button
                            type="button"
                            data-native-ui="table-cell-disclosure"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleRowClick();
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "inherit",
                              cursor: "pointer",
                              padding: 0,
                              textAlign: "left",
                              width: "100%",
                            }}
                          >
                            <div
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                fontWeight: "var(--font-weight-control-large)",
                              }}
                            >
                              {displayValue}
                            </div>
                            <div
                              style={{
                                fontSize: "var(--type-supporting-size)",
                                color: "var(--color-text-muted)",
                                marginTop: "calc(var(--space-xs) / 2)",
                              }}
                            >
                              {displayLanguage
                                ? getLanguageLabel(displayLanguage)
                                : t("translations.noLanguage")}
                            </div>
                          </button>
                        </td>
                        <td
                          style={{ fontSize: "var(--type-supporting-size)", whiteSpace: "nowrap" }}
                        >
                          {group.displayTranslation?.created_at
                            ? new Date(group.displayTranslation.created_at).toLocaleString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )
                            : "-"}
                        </td>
                        <td
                          style={{ fontSize: "var(--type-supporting-size)", whiteSpace: "nowrap" }}
                        >
                          {group.displayTranslation?.updated_at
                            ? new Date(group.displayTranslation.updated_at).toLocaleString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )
                            : "-"}
                        </td>
                        <td
                          style={{
                            position: "sticky",
                            right: 0,
                            background: isEditingThisKey
                              ? "var(--color-accent-muted)"
                              : isDeleted
                                ? "var(--color-danger-bg)"
                                : "var(--color-surface)",
                            zIndex: 5,
                            minWidth: "var(--admin-column-lg)",
                            width: "var(--admin-column-lg)",
                            boxShadow: "var(--shadow-e1)",
                          }}
                        >
                          {isEditingThisKey ? (
                            <div
                              style={{
                                color: "var(--color-accent)",
                                fontSize: "var(--type-supporting-size)",
                              }}
                            >
                              {t("translations.editing")}
                            </div>
                          ) : (
                            <div style={{ display: "flex", gap: "var(--space-xs)" }}>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleEdit({
                                    namespace: group.namespace,
                                    key_path: group.key_path,
                                  });
                                  setExpandedKeys({ [rowKey]: true });
                                }}
                                style={{
                                  border: "var(--control-border-width) solid var(--color-border)",
                                }}
                              >
                                {t("translations.edit")}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ background: "var(--color-surface-muted)" }}>
                          <td colSpan={7} style={{ padding: "var(--space-sm) var(--space-md)" }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                marginBottom: "var(--space-sm)",
                              }}
                            >
                              <div style={{ color: "var(--color-text-secondary)" }}>
                                {group.namespace}.{group.key_path}
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setShowArchivedByKey((prev) => ({
                                    ...prev,
                                    [rowKey]: !prev[rowKey],
                                  }));
                                }}
                                style={{
                                  background: showArchivedForKey
                                    ? "var(--color-accent)"
                                    : "transparent",
                                  border: "var(--control-border-width) solid var(--color-border)",
                                }}
                              >
                                {showArchivedForKey
                                  ? t("translations.hideArchive")
                                  : t("translations.archive")}
                              </Button>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: "var(--space-xs)",
                              }}
                            >
                              {languages.map((lang) => {
                                const activeTranslation = group.activeByLanguage.get(lang);
                                const deletedTranslation = editingTranslations?.data.find(
                                  (t) =>
                                    t.language === lang &&
                                    t.namespace === group.namespace &&
                                    t.key_path === group.key_path &&
                                    !!t.deleted_at,
                                );
                                const showDeleted =
                                  showArchivedForKey && !activeTranslation && deletedTranslation;
                                const value = activeTranslation?.value
                                  ? activeTranslation.value
                                  : showArchivedForKey
                                    ? deletedTranslation?.value
                                    : undefined;
                                return (
                                  <div key={lang}>
                                    <div
                                      style={{
                                        display: "flex",
                                        gap: "var(--space-md)",
                                        alignItems: "flex-start",
                                      }}
                                    >
                                      <div
                                        style={{
                                          minWidth: "var(--admin-column-lg)",
                                          fontWeight: "var(--font-weight-semibold)",
                                          color: "var(--color-text-primary)",
                                        }}
                                      >
                                        {getLanguageLabel(lang)}
                                      </div>
                                      <div
                                        style={{
                                          color: value
                                            ? "var(--color-text-primary)"
                                            : "var(--color-text-muted)",
                                          whiteSpace: "pre-wrap",
                                        }}
                                      >
                                        {value || t("translations.missing")}
                                      </div>
                                      {showDeleted && (
                                        <span
                                          style={{
                                            fontSize: "var(--type-supporting-size)",
                                            color: "var(--color-danger-text)",
                                            border:
                                              "var(--control-border-width) solid var(--color-danger)",
                                            borderRadius: "var(--radius-sm)",
                                            padding:
                                              "calc(var(--space-xs) / 2) calc(var(--space-xs) / 2)",
                                          }}
                                        >
                                          {t("translations.deleted")}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredTranslations.length > limit && (
            <div className="admin-pagination">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                {t("audit.previous")}
              </Button>
              <span style={{ color: "var(--color-text-primary)" }}>
                {t("translations.pageOf", {
                  page: page + 1,
                  total: Math.ceil(filteredTranslations.length / limit),
                })}
              </span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPage((p) => p + 1)}
                disabled={(page + 1) * limit >= filteredTranslations.length}
              >
                {t("audit.next")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default TranslationsPage;
