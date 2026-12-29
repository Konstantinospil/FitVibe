import type React from "react";
import { useState } from "react";
import { useUiText } from "../i18n/ui";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Checkbox, TextareaControl } from "@fitvibe/ui";
import { messagesApi, type ContactMessage } from "../services/api";
import { useAuthStore } from "../store/auth.store";
import { useThemeColors } from "../hooks/useThemeColors";

const MessagesPage: React.FC = () => {
  const colors = useThemeColors();
  const t = useUiText();
  const [page, setPage] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<ContactMessage | null>(null);
  const [showResponseInput, setShowResponseInput] = useState(false);
  const [responseText, setResponseText] = useState("");
  const limit = 50;
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const { data, isLoading, error } = useQuery({
    queryKey: ["messages", page, unreadOnly, openOnly],
    queryFn: () =>
      messagesApi.list({
        limit,
        offset: page * limit,
        unreadOnly,
        openOnly,
      }),
    enabled: isAuthenticated, // Only run query when authenticated
  });

  const queryClient = useQueryClient();

  const markReadMutation = useMutation({
    mutationFn: (messageId: string) => messagesApi.markRead(messageId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["messages"] });
    },
  });

  const handleMarkRead = (messageId: string) => {
    markReadMutation.mutate(messageId);
  };

  const handleViewMessage = (message: ContactMessage) => {
    setSelectedMessage(message);
    // Mark as read when viewing
    if (!message.readAt) {
      handleMarkRead(message.id);
    }
  };

  const handleCloseModal = () => {
    setSelectedMessage(null);
    setShowResponseInput(false);
    setResponseText("");
  };

  const markRespondedMutation = useMutation({
    mutationFn: (messageId: string) => messagesApi.markResponded(messageId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["messages"] });
    },
  });

  const saveResponseMutation = useMutation({
    mutationFn: ({ messageId, response }: { messageId: string; response: string }) =>
      messagesApi.saveResponse(messageId, response),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["messages"] });
    },
  });

  const handleReply = (
    email: string,
    topic?: string,
    message?: string,
    savedResponse?: string | null,
  ) => {
    // Construct mailto link with subject and body
    const subject = t("messages.replySubject", { topic: topic || t("messages.contactSubject") });
    let body = "";

    // Include saved response if it exists, otherwise include original message context
    if (savedResponse) {
      body = encodeURIComponent(savedResponse);
    } else if (message) {
      const bodyText = t("messages.originalBody", {
        email,
        topic: topic || t("messages.notAvailable"),
        message,
      });
      body = encodeURIComponent(bodyText);
    }

    const mailtoLink = `mailto:${email}?subject=${encodeURIComponent(subject)}${body ? `&body=${body}` : ""}`;

    // Open default email client with pre-filled recipient, subject, and body
    window.location.href = mailtoLink;
  };

  const handleMarkResponded = (messageId: string) => {
    markRespondedMutation.mutate(messageId);
  };

  const handleSaveResponse = (messageId: string, andSendEmail = false) => {
    if (!responseText.trim()) {
      return;
    }
    const responseToSave = responseText;
    saveResponseMutation.mutate(
      { messageId, response: responseToSave },
      {
        onSuccess: () => {
          // If andSendEmail is true, open mailto after saving with the response text
          if (andSendEmail && selectedMessage) {
            // Use setTimeout to ensure state is updated
            setTimeout(() => {
              handleReply(
                selectedMessage.email,
                selectedMessage.topic,
                selectedMessage.message,
                responseToSave,
              );
              setShowResponseInput(false);
              setResponseText("");
            }, 100);
          } else {
            setShowResponseInput(false);
            setResponseText("");
          }
          // Refresh the query to get updated message with response
          void queryClient.invalidateQueries({ queryKey: ["messages"] });
        },
      },
    );
  };

  const handleShowResponseInput = () => {
    // Don't allow editing if response already exists (read-only)
    if (selectedMessage?.response) {
      return; // Response is read-only once saved
    }
    setShowResponseInput(true);
    setResponseText("");
  };

  return (
    <div>
      <h1 className="admin-page-title">{t("messages.title")}</h1>

      <div
        style={{
          marginBottom: "var(--space-xl)",
          display: "flex",
          gap: "var(--space-xl)",
          flexWrap: "wrap",
        }}
      >
        <Checkbox
          label={t("messages.unreadOnly")}
          checked={unreadOnly}
          onChange={(e) => {
            setUnreadOnly(e.target.checked);
            setPage(0);
          }}
        />
        <Checkbox
          label={t("messages.openOnly")}
          checked={openOnly}
          onChange={(e) => {
            setOpenOnly(e.target.checked);
            setPage(0);
          }}
        />
      </div>

      {isLoading ? (
        <div style={{ color: colors.text }}>{t("common.loading")}</div>
      ) : error ? (
        <div style={{ color: "var(--vibe-explosivity)", padding: "var(--space-xl)" }}>
          {t("messages.loadError")} {error instanceof Error ? error.message : String(error)}
        </div>
      ) : !data || !data.messages || data.messages.length === 0 ? (
        <div className="admin-empty">
          {t("messages.empty")}
          {unreadOnly ? t("messages.unreadSuffix") : ""}
          {openOnly ? t("messages.openSuffix") : ""}
        </div>
      ) : (
        <>
          <div className="admin-table-frame">
            <table
              className="data-table data-table--padded data-table--lined data-table--headed"
              style={{ minWidth: "var(--admin-table-width-md)" }}
            >
              <thead>
                <tr>
                  <th>{t("login.email")}</th>
                  <th>{t("messages.topic")}</th>
                  <th>{t("messages.message")}</th>
                  <th>{t("messages.received")}</th>
                  <th>{t("messages.responded")}</th>
                  <th>{t("messages.status")}</th>
                  <th>{t("messages.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {data.messages.map((message) => (
                  <tr
                    key={message.id}
                    style={{
                      background: !message.readAt
                        ? "color-mix(in srgb, var(--vibe-strength) var(--transparency-disabled), transparent)"
                        : "transparent",
                    }}
                  >
                    <td>{message.email}</td>
                    <td>{message.topic}</td>
                    <td style={{ maxWidth: "var(--admin-field-width-lg)" }}>
                      <Button
                        onClick={() => handleViewMessage(message)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: colors.text,
                          cursor: "pointer",
                          textAlign: "left",
                          width: "100%",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: "underline",
                        }}
                        title={t("messages.viewFull")}
                      >
                        {message.message}
                      </Button>
                    </td>
                    <td>{new Date(message.createdAt).toLocaleString()}</td>
                    <td>
                      {message.respondedAt ? (
                        new Date(message.respondedAt).toLocaleString()
                      ) : (
                        <span style={{ color: "var(--color-text-muted)" }}>-</span>
                      )}
                    </td>
                    <td>
                      {message.readAt ? (
                        <span style={{ color: "var(--color-text-muted)" }}>
                          {t("messages.read")}
                        </span>
                      ) : (
                        <span style={{ color: "var(--vibe-strength)" }}>
                          {t("messages.unread")}
                        </span>
                      )}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          gap: "var(--space-xs)",
                          alignItems: "center",
                          flexWrap: "wrap",
                        }}
                      >
                        <Button
                          onClick={() => handleViewMessage(message)}
                          variant="secondary"
                          size="sm"
                        >
                          {t("messages.view")}
                        </Button>
                        {!message.respondedAt && (
                          <>
                            <Button
                              onClick={() =>
                                handleReply(
                                  message.email,
                                  message.topic,
                                  message.message,
                                  message.response,
                                )
                              }
                              variant="secondary"
                              size="sm"
                            >
                              {t("messages.reply")}
                            </Button>
                            <Button
                              onClick={() => handleMarkResponded(message.id)}
                              disabled={markRespondedMutation.isPending}
                              style={{
                                padding: "var(--space-xs) var(--space-md)",
                                background: "var(--vibe-regeneration)",
                                color: colors.text,
                                border: "none",
                                borderRadius: "var(--radius-sm)",
                                cursor: "pointer",
                                fontSize: "var(--type-supporting-size)",
                                whiteSpace: "nowrap",
                              }}
                              title={t("messages.markRespondedHint")}
                            >
                              {t("messages.markResponded")}
                            </Button>
                          </>
                        )}
                        {!message.readAt && (
                          <Button
                            onClick={() => handleMarkRead(message.id)}
                            disabled={markReadMutation.isPending}
                            style={{
                              padding: "var(--space-xs) var(--space-md)",
                              background: "var(--vibe-strength)",
                              color: colors.text,
                              border: "none",
                              borderRadius: "var(--radius-sm)",
                              cursor: "pointer",
                              fontSize: "var(--type-supporting-size)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {t("messages.markRead")}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.messages.length >= limit && (
            <div className="admin-pagination">
              <Button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                style={{
                  padding: "var(--space-sm) var(--space-lg)",
                  background: page === 0 ? colors.border : colors.accent,
                  color: colors.text,
                  border: "none",
                  borderRadius: "var(--radius-sm)",
                  cursor: page === 0 ? "not-allowed" : "pointer",
                }}
              >
                {t("messages.previous")}
              </Button>
              <span style={{ color: colors.text }}>{t("messages.page", { number: page + 1 })}</span>
              <Button
                onClick={() => setPage((p) => p + 1)}
                disabled={data.messages.length < limit}
                style={{
                  padding: "var(--space-sm) var(--space-lg)",
                  background: data.messages.length < limit ? colors.border : colors.accent,
                  color: colors.text,
                  border: "none",
                  borderRadius: "var(--radius-sm)",
                  cursor: data.messages.length < limit ? "not-allowed" : "pointer",
                }}
              >
                {t("messages.next")}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Message Detail Modal */}
      {selectedMessage && (
        <div className="admin-dialog-backdrop" onClick={handleCloseModal}>
          <div className="admin-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="admin-dialog-header">
              <h2 className="text-xl">{t("messages.details")}</h2>
              <Button
                onClick={handleCloseModal}
                style={{
                  background: "transparent",
                  border: "none",
                  color: colors.text,
                  fontSize: "var(--type-section-title-size)",
                  cursor: "pointer",
                  padding: "calc(var(--space-xs) / 2) var(--space-xs)",
                }}
              >
                ×
              </Button>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div className="admin-entry-label">{t("messages.from")}</div>
              <div className="admin-entry-value">{selectedMessage.email}</div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div className="admin-entry-label">{t("messages.topicLabel")}</div>
              <div className="admin-entry-value">{selectedMessage.topic}</div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div className="admin-entry-label">{t("messages.date")}</div>
              <div className="admin-entry-value">
                {new Date(selectedMessage.createdAt).toLocaleString()}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div className="admin-entry-label">{t("messages.statusLabel")}</div>
              <div style={{ marginBottom: "var(--space-md)" }}>
                {selectedMessage.readAt ? (
                  <span style={{ color: "var(--color-text-muted)" }}>{t("messages.read")}</span>
                ) : (
                  <span style={{ color: "var(--vibe-strength)" }}>{t("messages.unread")}</span>
                )}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-lg)" }}>
              <div className="admin-detail-label">{t("messages.messageLabel")}</div>
              <div
                style={{
                  color: colors.text,
                  fontSize: "var(--type-body-size)",
                  lineHeight: "var(--type-body-line-height)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  background: "var(--color-input-bg)",
                  padding: "var(--space-md)",
                  borderRadius: "var(--radius-sm)",
                  border: `var(--control-border-width) solid ${colors.border}`,
                  minHeight: "var(--textarea-min-height)",
                  maxHeight: "var(--admin-scroll-height-lg)",
                  overflow: "auto",
                }}
              >
                {selectedMessage.message}
              </div>
            </div>

            {selectedMessage.response && (
              <div style={{ marginBottom: "var(--space-lg)" }}>
                <div className="admin-detail-label">{t("messages.recordedResponse")}</div>
                <div
                  style={{
                    color: colors.text,
                    fontSize: "var(--type-body-size)",
                    lineHeight: "var(--type-body-line-height)",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    background: "var(--color-surface-muted)",
                    padding: "var(--space-md)",
                    borderRadius: "var(--radius-sm)",
                    border: `var(--control-border-width) solid ${colors.border}`,
                    minHeight: "var(--admin-scroll-height-xs)",
                    maxHeight: "var(--admin-scroll-height-md)",
                    overflow: "auto",
                  }}
                >
                  {selectedMessage.response}
                </div>
              </div>
            )}

            {showResponseInput && (
              <div style={{ marginBottom: "var(--space-lg)" }}>
                <div className="admin-detail-label">{t("messages.addResponse")}</div>
                <TextareaControl
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder={t("messages.responsePlaceholder")}
                  rows={8}
                  style={{
                    width: "100%",
                    padding: "var(--space-md)",
                    background: "var(--color-surface-muted)",
                    border: `var(--control-border-width) solid ${colors.border}`,
                    borderRadius: "var(--radius-sm)",
                    color: colors.text,
                    fontSize: "var(--type-body-size)",
                    fontFamily: "var(--font-family-body)",
                    resize: "vertical",
                  }}
                />
                <div
                  style={{
                    display: "flex",
                    gap: "var(--space-md)",
                    marginTop: "var(--space-md)",
                    flexWrap: "wrap",
                  }}
                >
                  <Button
                    onClick={() => handleSaveResponse(selectedMessage.id, true)}
                    disabled={!responseText.trim() || saveResponseMutation.isPending}
                    style={{
                      padding: "var(--space-sm) var(--space-lg)",
                      background:
                        responseText.trim() && !saveResponseMutation.isPending
                          ? colors.accent
                          : colors.border,
                      color: colors.text,
                      border: "none",
                      borderRadius: "var(--radius-sm)",
                      cursor:
                        responseText.trim() && !saveResponseMutation.isPending
                          ? "pointer"
                          : "not-allowed",
                      fontSize: "var(--type-body-size)",
                    }}
                  >
                    {saveResponseMutation.isPending ? t("messages.saving") : t("messages.saveSend")}
                  </Button>
                  <Button
                    onClick={() => handleSaveResponse(selectedMessage.id, false)}
                    disabled={!responseText.trim() || saveResponseMutation.isPending}
                    style={{
                      padding: "var(--space-sm) var(--space-lg)",
                      background:
                        responseText.trim() && !saveResponseMutation.isPending
                          ? colors.border
                          : "var(--color-secondary-active)",
                      color: colors.text,
                      border: "none",
                      borderRadius: "var(--radius-sm)",
                      cursor:
                        responseText.trim() && !saveResponseMutation.isPending
                          ? "pointer"
                          : "not-allowed",
                      fontSize: "var(--type-body-size)",
                    }}
                  >
                    {saveResponseMutation.isPending ? t("messages.saving") : t("messages.saveOnly")}
                  </Button>
                  <Button
                    onClick={() => {
                      setShowResponseInput(false);
                      setResponseText("");
                    }}
                    variant="ghost"
                  >
                    {t("messages.cancel")}
                  </Button>
                </div>
              </div>
            )}

            <div
              style={{
                display: "flex",
                gap: "var(--space-md)",
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              {!selectedMessage.respondedAt && (
                <>
                  <Button
                    onClick={() =>
                      handleReply(
                        selectedMessage.email,
                        selectedMessage.topic,
                        selectedMessage.message,
                        selectedMessage.response,
                      )
                    }
                    variant="secondary"
                  >
                    {t("messages.replyEmail")}
                  </Button>
                </>
              )}
              {!selectedMessage.response && !showResponseInput && (
                <Button onClick={handleShowResponseInput} variant="secondary">
                  {t("messages.recordResponse")}
                </Button>
              )}
              {selectedMessage.response && (
                <Button
                  onClick={() =>
                    handleReply(
                      selectedMessage.email,
                      selectedMessage.topic,
                      selectedMessage.message,
                      selectedMessage.response,
                    )
                  }
                  style={{
                    padding: "var(--space-sm) var(--space-lg)",
                    background: "var(--vibe-regeneration)",
                    color: colors.text,
                    border: "none",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer",
                    fontSize: "var(--type-body-size)",
                  }}
                >
                  {t("messages.sendRecorded")}
                </Button>
              )}
              {!selectedMessage.readAt && (
                <Button
                  onClick={() => {
                    handleMarkRead(selectedMessage.id);
                    handleCloseModal();
                  }}
                  disabled={markReadMutation.isPending}
                  style={{
                    padding: "var(--space-sm) var(--space-lg)",
                    background: "var(--vibe-strength)",
                    color: colors.text,
                    border: "none",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer",
                    fontSize: "var(--type-body-size)",
                  }}
                >
                  {t("messages.markAsRead")}
                </Button>
              )}
              <Button onClick={handleCloseModal} variant="ghost">
                {t("messages.close")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MessagesPage;
