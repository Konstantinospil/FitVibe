/**
 * Operations that generate-openapi.mjs describes in short form: what the route does, who
 * may call it, its parameters, its request body and its status codes. They don't describe
 * the response body yet. openapi-routes.contract.test.ts compares them with
 * the live app: routes and access rules for all, and bodies where `validate` checks them.
 */

const string = { type: "string" };
const uuid = { type: "string", format: "uuid" };
const boolean = { type: "boolean" };
const integer = { type: "integer" };
const date = { type: "string", format: "date" };
const dateTime = { type: "string", format: "date-time" };
const text = (maxLength, minLength = 1) => ({
  type: "string",
  minLength,
  ...(maxLength ? { maxLength } : {}),
});
const oneOf = (...values) => ({ type: "string", enum: values });
const orNull = (schema) => ({ ...schema, nullable: true });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

/** A request body: a key ending in `?` is optional. */
const body = (fields) => {
  const keys = Object.keys(fields);
  const name = (key) => key.replace(/\?$/, "");
  const required = keys.filter((key) => !key.endsWith("?"));
  return {
    type: "object",
    properties: Object.fromEntries(keys.map((key) => [name(key), fields[key]])),
    ...(required.length > 0 ? { required } : {}),
  };
};

const page = (fallback, maximum) => ({
  limit: { ...integer, minimum: 1, maximum, default: fallback },
  offset: { ...integer, minimum: 0, default: 0 },
});
const range = {
  period: string,
  from: { ...string, description: "Start of a custom range; needs `to`." },
  to: { ...string, description: "End of a custom range; needs `from`." },
};

const totpCode = { type: "string", pattern: "^\\d{6}$", description: "A fresh authenticator code" };
const draftRevision = {
  maximum: Number.MAX_SAFE_INTEGER,
  type: "integer",
  minimum: 1,
  description: "The revision that the draft was read with",
};
const code = { type: "string", pattern: "^\\d{6}$" };
const visibility = oneOf("private", "public", "followers", "link");
const planFields = {
  "start_date?": orNull(date),
  "end_date?": orNull(date),
  "duration_weeks?": orNull({ ...integer, minimum: 1, maximum: 52 }),
  "target_frequency?": orNull({ ...integer, minimum: 1, maximum: 7 }),
  "time_zone?": { type: "string", maxLength: 128 },
};
const moderation = body({ "reason?": string, totpCode });
const translationValue = { type: "string", minLength: 1 };
const trendGroup = oneOf("day", "week", "month");
const legalDocument = oneOf("terms", "privacy", "cookie");

const PUBLIC = { access: "public" };
const ADMIN = { access: "admin" };
const SUPERADMIN = { access: "superadmin" };
const LEGAL_OFFICER = { access: "legal_officer" };

/** "method path": [tag, summary, details]. Without `access`, any signed-in user may call it. */
const ROUTES = {
  // Auth
  "get /csrf-token": ["Auth", "Get a CSRF token for state-changing requests", PUBLIC],
  "get /auth/jwks": ["Auth", "Public keys that verify access tokens", PUBLIC],
  "get /auth/verify": ["Auth", "Confirm an email address", { ...PUBLIC, query: { token: string } }],
  "post /auth/verify/resend": [
    "Auth",
    "Send the confirmation email again",
    { ...PUBLIC, body: ref("ResendVerificationRequest") },
  ],
  "post /auth/login/verify-2fa": [
    "Auth",
    "Finish a sign-in with a second factor",
    { ...PUBLIC, body: ref("Verify2FALoginRequest") },
  ],
  "get /auth/admin-password/status": ["Auth", "Whether the administrator must change the password"],
  "post /auth/password/forgot": [
    "Auth",
    "Request a password reset email. The answer is the same for unknown addresses",
    { ...PUBLIC, body: ref("ForgotPasswordRequest"), status: 202 },
  ],
  "post /auth/password/reset": [
    "Auth",
    "Set a new password with a reset token",
    { ...PUBLIC, body: ref("ResetPasswordRequest") },
  ],
  "get /auth/sessions": ["Auth", "List the caller's sign-ins"],
  "post /auth/sessions/revoke": [
    "Auth",
    "End one sign-in, all of them, or all but this one. 204 if the current one ended",
    {
      body: body({ "sessionId?": uuid, "revokeAll?": boolean, "revokeOthers?": boolean }),
      status: [200, 204],
    },
  ],
  "post /auth/terms/accept": [
    "Auth",
    "Accept the current terms. Needs an access token, or the cookie that a sign-in sets when it is refused with `TERMS_VERSION_OUTDATED`",
    { ...PUBLIC, body: body({ terms_accepted: boolean }) },
  ],
  "post /auth/terms/revoke": ["Auth", "Withdraw the acceptance of the terms"],
  "post /auth/privacy/accept": [
    "Auth",
    "Acknowledge the current privacy policy",
    { body: body({ privacy_policy_accepted: boolean }) },
  ],
  "post /auth/privacy/revoke": ["Auth", "Withdraw the acknowledgement of the privacy policy"],
  "get /auth/legal-documents/versions": ["Auth", "Current versions of the legal documents", PUBLIC],
  "get /auth/legal-documents/status": ["Auth", "Which legal documents the caller must accept"],
  "get /auth/2fa/setup": ["Auth", "Start setting up two-factor sign-in"],
  "post /auth/2fa/setup": [
    "Auth",
    "Start the setup again, for example on a new device",
    { body: body({ password: text(), "code?": text() }) },
  ],
  "post /auth/2fa/enable": [
    "Auth",
    "Turn on two-factor sign-in. Send the code as `code` or `token`",
    { body: body({ "code?": code, "token?": code }) },
  ],
  "post /auth/2fa/verify": [
    "Auth",
    "Check a code. Send it as `code` or `token`",
    { body: body({ "code?": code, "token?": code }) },
  ],
  "post /auth/2fa/disable": [
    "Auth",
    "Turn off two-factor sign-in",
    { body: body({ password: text(), code: text() }) },
  ],
  "post /auth/2fa/backup-codes/regenerate": [
    "Auth",
    "Replace the backup codes",
    { body: body({ password: text(), code: text() }) },
  ],
  "post /auth/2fa/invitation/dismiss": ["Auth", "Hide the invitation to two-factor sign-in"],
  "get /auth/2fa/status": ["Auth", "Whether two-factor sign-in is on"],

  // Users
  "post /users/avatar": ["Users", "Upload the caller's avatar", { file: "avatar" }],
  "post /users/me/avatar": ["Users", "Upload the caller's avatar", { file: "avatar" }],
  "get /users/avatar/{id}": ["Users", "Get an avatar image", { ...PUBLIC, content: "image/*" }],
  "delete /users/avatar": ["Users", "Delete the caller's avatar", { status: 204 }],
  "delete /users/me/avatar": ["Users", "Delete the caller's avatar", { status: 204 }],
  "post /users/change-password": [
    "Users",
    "Change the caller's password. 200 carries a warning about the new password",
    { body: body({ currentPassword: text(128), newPassword: text(128, 12) }), status: [200, 204] },
  ],
  "delete /users/me": [
    "Users",
    "Schedule the deletion of the caller's account",
    { body: body({ password: text(128, 12) }), status: 202 },
  ],
  "get /users/me/contacts": ["Users", "List the caller's email addresses and phone numbers"],
  "put /users/me/contacts/email": [
    "Users",
    "Change the caller's email address",
    { body: body({ email: { type: "string", format: "email", maxLength: 254 } }) },
  ],
  "put /users/me/contacts/phone": [
    "Users",
    "Change the caller's phone number",
    { body: body({ phone: text(32, 5), "isRecovery?": boolean }) },
  ],
  "post /users/me/contacts/{contactId}/request-verification": [
    "Users",
    "Ask for a verification token for a contact",
    { status: 201 },
  ],
  "post /users/me/contacts/{contactId}/verify": [
    "Users",
    "Verify a contact with its token",
    { body: body({ token: text(256, 10) }) },
  ],
  "delete /users/me/contacts/{contactId}": ["Users", "Delete a contact", { status: 204 }],
  "get /users/me/metrics": ["Users", "The caller's profile figures"],
  "get /users/{userId}/metrics": [
    "Users",
    "Profile figures of the caller, or of anyone for admins",
  ],
  "post /users/{alias}/follow": ["Users", "Follow an athlete", { status: 201 }],
  "delete /users/{alias}/follow": ["Users", "Stop following an athlete"],
  "get /users/{alias}/followers": [
    "Users",
    "List an athlete's followers",
    { query: page(20, 100) },
  ],
  "get /users/{alias}/following": [
    "Users",
    "List the athletes someone follows",
    { query: page(20, 100) },
  ],
  "get /users": [
    "Users",
    "List users",
    {
      ...ADMIN,
      query: { limit: { ...integer, default: 50 }, offset: { ...integer, default: 0 } },
    },
  ],
  "post /users": [
    "Users",
    "Create a user",
    {
      ...ADMIN,
      body: {
        allOf: [ref("CreateUserRequest"), body({ totpCode })],
      },
      status: 201,
    },
  ],
  "get /users/{id}": ["Users", "Get a user", ADMIN],
  "patch /users/{id}/status": [
    "Users",
    "Change a user's account status",
    {
      ...ADMIN,
      body: body({
        status: oneOf("pending_verification", "active", "suspended", "banned", "pending_deletion"),
        totpCode,
      }),
    },
  ],

  // Exercises
  "get /exercise-types": [
    "Exercises",
    "List exercise types",
    { ...PUBLIC, query: { locale: string } },
  ],
  "get /exercise-types/{code}": ["Exercises", "Get an exercise type", PUBLIC],
  "post /exercise-types": [
    "Exercises",
    "Create an exercise type",
    { ...ADMIN, body: ref("CreateExerciseTypeRequest"), status: 201 },
  ],
  "patch /exercise-types/{code}": [
    "Exercises",
    "Change an exercise type",
    {
      ...ADMIN,
      body: body({ "name?": text(100, 3), "description?": { type: "string", maxLength: 255 } }),
    },
  ],
  "delete /exercise-types/{code}": [
    "Exercises",
    "Delete an exercise type",
    { ...ADMIN, status: 204 },
  ],

  // Sessions
  "get /sessions/{id}": ["Sessions", "Get one of the caller's workouts"],
  "post /sessions/{id}/clone": [
    "Sessions",
    "Copy one of the caller's own workouts. Send `planned_at` or `date_offset_days`, not both",
    {
      body: body({
        "planned_at?": dateTime,
        "date_offset_days?": { ...integer, minimum: -365, maximum: 365 },
        "title?": orNull(text(100, 2)),
        "notes?": orNull({ type: "string", maxLength: 1000 }),
        "visibility?": visibility,
        "recurrence_rule?": orNull({ type: "string", maxLength: 255 }),
        "plan_id?": orNull(uuid),
        "include_actual?": boolean,
      }),
      status: 201,
    },
  ],
  "post /sessions/{id}/recurrence": [
    "Sessions",
    "Plan a workout again at a fixed interval",
    {
      body: body({
        occurrences: { ...integer, minimum: 1, maximum: 52 },
        offset_days: { ...integer, minimum: 1, maximum: 180 },
        "start_from?": dateTime,
        "include_actual?": boolean,
        "plan_id?": orNull(uuid),
        "visibility?": visibility,
        "title?": orNull(text(100, 2)),
        "notes?": orNull({ type: "string", maxLength: 1000 }),
        "recurrence_rule?": orNull({ type: "string", maxLength: 255 }),
      }),
      status: 201,
    },
  ],
  "delete /sessions/{id}": ["Sessions", "Delete a workout", { status: 204 }],

  // Plans
  "get /plans": [
    "Plans",
    "List the caller's plans",
    {
      query: {
        status: string,
        includeArchived: boolean,
        search: string,
        limit: integer,
        offset: integer,
      },
    },
  ],
  "get /plans/stats": ["Plans", "Figures across the caller's plans"],
  "post /plans": [
    "Plans",
    "Create a plan",
    { body: body({ name: text(200), ...planFields }), status: 201 },
  ],
  "get /plans/{id}": ["Plans", "Get a plan"],
  "patch /plans/{id}": [
    "Plans",
    "Change a plan",
    {
      body: body({
        "name?": text(200),
        "status?": oneOf("active", "completed"),
        ...planFields,
      }),
    },
  ],
  "post /plans/{id}/activate": ["Plans", "Make a plan the active one"],
  "post /plans/{id}/archive": ["Plans", "Archive a plan", { status: 204 }],
  "delete /plans/{id}": ["Plans", "Delete a plan", { status: 204 }],

  // Progress
  "get /progress/summary": ["Progress", "Training totals of a period", { query: range }],
  "get /progress/trends": [
    "Progress",
    "Training totals per day, week or month",
    { query: { ...range, group_by: { ...trendGroup, default: "day" } } },
  ],
  "get /progress/exercises": ["Progress", "Totals per exercise", { query: range }],
  "get /progress/plans": ["Progress", "Progress of the caller's plans"],
  "get /progress/records": ["Progress", "Personal records"],
  "get /progress/vibes": [
    "Progress",
    "Points per Vibe and month",
    { query: { months: { ...oneOf("3", "6", "12", "18", "24"), default: "12" } } },
  ],
  "get /progress/vibe-balance": [
    "Progress",
    "How the training is spread over the Vibes",
    { query: range },
  ],
  "get /progress/export": [
    "Progress",
    "Download the training figures",
    {
      query: {
        ...range,
        format: { ...oneOf("json", "csv"), default: "json" },
        group_by: { ...trendGroup, default: "week" },
        include_private: { ...oneOf("true", "false"), default: "false" },
      },
    },
  ],

  // Points
  "get /points": ["Points", "The caller's points"],
  "get /points/history": [
    "Points",
    "How the caller earned points, newest first",
    {
      query: {
        cursor: string,
        limit: { ...integer, minimum: 1, maximum: 100 },
        from: string,
        to: string,
      },
    },
  ],
  "get /points/badges/earned": ["Points", "The caller's badges"],
  "get /points/badges": ["Points", "Every badge and how to earn it", PUBLIC],

  // Feed
  "get /feed": [
    "Feed",
    "Shared workouts",
    {
      query: {
        scope: { ...oneOf("public", "following", "me"), default: "public" },
        sort: { ...oneOf("date", "popularity", "relevance"), default: "date" },
        q: string,
        ...page(20, 100),
      },
    },
  ],
  "get /feed/billboard": [
    "Feed",
    "Workouts with the most nods",
    { query: { limit: page(10, 50).limit } },
  ],
  "post /feed/session/{sessionId}/publish": [
    "Feed",
    "Publish a workout to the feed",
    { status: 201 },
  ],
  "post /feed/session/{sessionId}/clone": [
    "Feed",
    "Copy a workout that is shared with the caller",
    { status: 201 },
  ],
  "post /feed/session/{sessionId}/bookmark": ["Feed", "Bookmark a shared workout"],
  "delete /feed/session/{sessionId}/bookmark": ["Feed", "Remove a bookmark"],
  "get /feed/bookmarks": ["Feed", "List the caller's bookmarks", { query: page(50, 100) }],
  "post /feed/item/{feedItemId}/nod": ["Feed", "Nod at a workout"],
  "delete /feed/item/{feedItemId}/nod": ["Feed", "Take a nod back"],
  "get /feed/item/{feedItemId}/comments": ["Feed", "List comments", { query: page(50, 200) }],
  "post /feed/item/{feedItemId}/comments": [
    "Feed",
    "Write a comment",
    { body: body({ body: string }), status: 201 },
  ],
  "delete /feed/comments/{commentId}": ["Feed", "Delete a comment"],
  "post /feed/item/{feedItemId}/report": [
    "Feed",
    "Report a workout",
    { body: ref("ReportFeedItemRequest"), status: 201 },
  ],
  "post /feed/comments/{commentId}/report": [
    "Feed",
    "Report a comment",
    { body: ref("ReportFeedItemRequest"), status: 201 },
  ],
  "post /feed/users/{alias}/block": ["Feed", "Block an athlete"],
  "delete /feed/users/{alias}/block": ["Feed", "Unblock an athlete"],
  "post /feed/users/{alias}/follow": ["Feed", "Follow an athlete"],
  "delete /feed/users/{alias}/follow": ["Feed", "Stop following an athlete"],
  "get /feed/users/{alias}/followers": [
    "Feed",
    "List an athlete's followers",
    { query: page(20, 100) },
  ],
  "get /feed/users/{alias}/following": [
    "Feed",
    "List the athletes someone follows",
    { query: page(20, 100) },
  ],

  // Contact
  "post /contact": [
    "Contact",
    "Send a message to the operators",
    {
      ...PUBLIC,
      body: body({
        email: { type: "string", format: "email", maxLength: 255 },
        topic: text(200),
        message: text(5000),
      }),
      status: 201,
    },
  ],
  "get /contact/messages": [
    "Contact",
    "List messages",
    {
      ...ADMIN,
      query: { limit: integer, offset: integer, unreadOnly: boolean, openOnly: boolean },
    },
  ],
  "get /contact/messages/{id}": ["Contact", "Get a message", ADMIN],
  "post /contact/messages/{id}/read": ["Contact", "Mark a message as read", ADMIN],
  "post /contact/messages/{id}/responded": ["Contact", "Mark a message as answered", ADMIN],
  "post /contact/messages/{id}/response": [
    "Contact",
    "Save the answer to a message",
    { ...ADMIN, body: body({ response: text(5000) }) },
  ],

  // Administration
  "get /admin/ops/status": ["Administration", "State of the services and open work", ADMIN],
  "get /admin/reports": [
    "Administration",
    "List reported content",
    {
      ...ADMIN,
      query: {
        status: { ...oneOf("pending", "reviewed", "dismissed", "all"), default: "pending" },
        ...page(50, 100),
      },
    },
  ],
  "post /admin/reports/{reportId}/moderate": [
    "Administration",
    "Decide on a report. Hiding and banning need a fresh authenticator code",
    { ...ADMIN, body: body({ action: oneOf("dismiss", "hide", "ban"), "totpCode?": totpCode }) },
  ],
  "get /admin/action-mappings": ["Administration", "Display names of audit log actions", ADMIN],
  "post /admin/action-mappings": [
    "Administration",
    "Set the display name of an audit log action",
    { ...ADMIN, body: body({ action: text(255), uiName: text(255) }) },
  ],
  "get /admin/users/search": [
    "Administration",
    "Search users",
    { ...ADMIN, query: { q: string, ...page(20, 50) } },
  ],
  "post /admin/users/{userId}/action": [
    "Administration",
    "Suspend, ban, activate or delete a user",
    {
      ...ADMIN,
      body: body({
        action: oneOf("suspend", "ban", "activate", "delete"),
        "reason?": string,
        totpCode,
      }),
    },
  ],
  "post /admin/users/{userId}/suspend": [
    "Administration",
    "Suspend a user",
    { ...ADMIN, body: moderation },
  ],
  "post /admin/users/{userId}/ban": [
    "Administration",
    "Ban a user",
    { ...ADMIN, body: moderation },
  ],
  "post /admin/users/{userId}/activate": [
    "Administration",
    "Activate a user",
    { ...ADMIN, body: moderation },
  ],
  "delete /admin/users/{userId}": [
    "Administration",
    "Delete a user",
    { ...ADMIN, body: moderation },
  ],
  "post /admin/users/{userId}/role": [
    "Administration",
    "Change a user's role. Privileged roles are changed by a superadmin",
    {
      ...ADMIN,
      body: body({ role: oneOf("athlete", "coach", "support"), "reason?": string, totpCode }),
    },
  ],
  "post /admin/users/{userId}/send-verification-email": [
    "Administration",
    "Send a user the confirmation email again",
    ADMIN,
  ],
  "post /admin/users/{userId}/send-password-reset": [
    "Administration",
    "Send a user a password reset email",
    ADMIN,
  ],
  "delete /admin/users/{userId}/avatar": [
    "Administration",
    "Delete a user's avatar",
    { ...ADMIN, body: moderation },
  ],
  "delete /admin/users/{userId}/display-name": [
    "Administration",
    "Delete a user's display name",
    { ...ADMIN, body: moderation },
  ],
  "get /admin/superadmin/privileges/admins": [
    "Administration",
    "List admins and superadmins",
    SUPERADMIN,
  ],
  "post /admin/superadmin/sudo": [
    "Administration",
    "Confirm the password before a privileged change",
    { ...SUPERADMIN, body: body({ password: string }) },
  ],
  "post /admin/superadmin/privileges/admins/{userId}/role": [
    "Administration",
    "Change an admin's role",
    {
      ...SUPERADMIN,
      body: body({
        role: oneOf("admin", "superadmin", "legal_officer", "athlete"),
        "reason?": string,
        totpCode: string,
      }),
    },
  ],
  "get /logs": [
    "Administration",
    "List audit log entries",
    {
      ...ADMIN,
      query: {
        action: string,
        entityType: string,
        actorUserId: string,
        outcome: string,
        requestId: string,
        severity: string,
        resolved: boolean,
        createdFrom: string,
        createdTo: string,
        limit: { ...integer, default: 100 },
        offset: { ...integer, default: 0 },
      },
    },
  ],
  "get /logs/recent-activity": [
    "Administration",
    "The newest audit log entries",
    { ...ADMIN, query: { limit: { ...integer, default: 20 } } },
  ],
  "patch /logs/{logId}": [
    "Administration",
    "Review an audit log entry. At least one field is needed",
    {
      ...ADMIN,
      body: body({
        "severity?": oneOf("info", "warning", "error", "critical"),
        "resolved?": boolean,
      }),
    },
  ],
  "patch /logs/bulk": [
    "Administration",
    "Resolve or reopen several audit log entries",
    {
      ...ADMIN,
      body: body({
        ids: { type: "array", items: uuid, minItems: 1, maxItems: 500 },
        resolved: boolean,
      }),
    },
  ],

  // System
  "get /system/health": ["System", "Health of the server", PUBLIC],
  "get /system/config": ["System", "Settings the apps need before a sign-in", PUBLIC],
  "get /system/read-only/status": ["System", "Whether the server is read-only", PUBLIC],
  "get /system/settings/status": ["System", "State of the application settings", SUPERADMIN],
  "post /system/settings/maintenance/enable": [
    "System",
    "Turn on maintenance mode",
    { ...SUPERADMIN, body: body({ "reason?": string }) },
  ],
  "post /system/settings/maintenance/disable": ["System", "Turn off maintenance mode", SUPERADMIN],
  "post /system/settings/revisions/stage": [
    "System",
    "Prepare a change of the settings",
    {
      ...SUPERADMIN,
      body: body({
        "reason?": string,
        "changes?": { type: "object", additionalProperties: true },
      }),
      status: 201,
    },
  ],
  "post /system/settings/revisions/{revisionId}/commit": [
    "System",
    "Apply a prepared change of the settings",
    { ...SUPERADMIN, body: body({ totpCode: string }) },
  ],

  // Consent, translations and legal documents
  "get /consent/cookie-status": [
    "Consent",
    "The visitor's cookie choice, and the published texts of the cookie dialog in the language of `Accept-Language`",
    PUBLIC,
  ],
  "post /consent/cookie-preferences": [
    "Consent",
    "Save the visitor's cookie choice. `essential` must be true",
    {
      ...PUBLIC,
      body: body({
        essential: boolean,
        preferences: boolean,
        analytics: boolean,
        marketing: boolean,
        "source?": oneOf("banner", "policy", "settings"),
      }),
    },
  ],
  "get /translations/{language}": [
    "Translations",
    "Texts of a language",
    { ...PUBLIC, query: { namespace: string } },
  ],
  "get /translations": [
    "Translations",
    "Search texts",
    {
      ...ADMIN,
      query: {
        language: string,
        namespace: string,
        search: string,
        keyPath: string,
        activeOnly: boolean,
        limit: { ...integer, minimum: 1, maximum: 1000 },
        offset: { ...integer, minimum: 0 },
      },
    },
  ],
  "get /translations/namespace-updates": ["Translations", "When each namespace changed", ADMIN],
  "get /translations/metadata": ["Translations", "Languages and namespaces", ADMIN],
  "post /translations": [
    "Translations",
    "Create a text",
    {
      ...ADMIN,
      body: body({
        namespace: text(50),
        key_path: text(500),
        language: text(10, 2),
        value: translationValue,
      }),
      status: 201,
    },
  ],
  "put /translations/{language}/{namespace}/{keyPath}": [
    "Translations",
    "Change a text",
    { ...ADMIN, body: body({ value: translationValue }) },
  ],
  "post /translations/bulk": [
    "Translations",
    "Change a text in several languages",
    {
      ...ADMIN,
      body: body({
        namespace: text(50),
        key_path: text(500),
        translations: { type: "object", additionalProperties: translationValue },
      }),
    },
  ],
  "delete /translations/{language}/{namespace}/{keyPath}": [
    "Translations",
    "Delete a text",
    { ...ADMIN, status: 204 },
  ],
  "get /legal/versions": ["Legal", "Current versions of the legal documents", PUBLIC],
  "get /legal/documents/{documentType}": [
    "Legal",
    "The published text of a legal document",
    { ...PUBLIC, query: { language: { ...string, default: "en" } } },
  ],
  "get /legal/parameters": [
    "Legal",
    "Values with a legal effect, their limits, and past and planned changes",
    LEGAL_OFFICER,
  ],
  "post /legal/parameters/changes": [
    "Legal",
    "Change values with a legal effect, at once or from `effectiveAt`",
    {
      ...LEGAL_OFFICER,
      body: body({
        changes: { type: "object", additionalProperties: { type: ["string", "number"] } },
        reason: text(1000),
        "effectiveAt?": dateTime,
        totpCode,
      }),
      status: 201,
    },
  ],
  "post /legal/parameters/changes/{changeId}/cancel": [
    "Legal",
    "Cancel a planned change",
    { ...LEGAL_OFFICER, body: body({ totpCode }), status: 204 },
  ],
  "get /legal/drafts": [
    "Legal",
    "Which documents would read differently if they were published now",
    LEGAL_OFFICER,
  ],
  "get /legal/drafts/{documentType}/{language}": [
    "Legal",
    "The parts of a draft, and what can be done with each of them",
    LEGAL_OFFICER,
  ],
  "put /legal/drafts/{documentType}/{language}": [
    "Legal",
    "Change one passage of a draft",
    {
      ...LEGAL_OFFICER,
      body: body({ revision: draftRevision, path: text(200), value: text(10000) }),
      status: 204,
    },
  ],
  "post /legal/drafts/{documentType}/structure": [
    "Legal",
    "Add, remove or move a part of a draft in every language; answers with its new `path`",
    {
      ...LEGAL_OFFICER,
      body: {
        oneOf: [
          body({
            action: oneOf("add"),
            revision: draftRevision,
            path: text(200),
            kind: oneOf("section", "paragraph", "list", "item", "row"),
          }),
          body({ action: oneOf("remove"), revision: draftRevision, path: text(200) }),
          body({
            action: oneOf("move"),
            revision: draftRevision,
            path: text(200),
            direction: oneOf("up", "down"),
          }),
        ],
      },
    },
  ],
  "post /legal/drafts/{documentType}/undo": [
    "Legal",
    "Take back the last change of a draft",
    { ...LEGAL_OFFICER, body: body({ revision: draftRevision }), status: 204 },
  ],
  "get /legal/publications": [
    "Legal",
    "List publications",
    { ...LEGAL_OFFICER, query: { documentType: legalDocument } },
  ],
  "post /legal/publications/{documentType}": [
    "Legal",
    "Publish the current draft of a legal document",
    {
      ...LEGAL_OFFICER,
      body: body({
        changeClass: oneOf("editorial", "material"),
        userAction: oneOf("none", "acknowledge", "accept", "renew_consent"),
        "effectiveAt?": dateTime,
      }),
      status: 201,
    },
  ],
};

const error = (description) => ({
  description,
  content: { "application/json": { schema: ref("ErrorResponse") } },
});

const OUTCOME = {
  200: "Success.",
  201: "Created.",
  202: "Accepted; the work happens later.",
  204: "Success, without content.",
};
const NO_CONTENT = 204;

function operation(path, [tag, summary, details = {}]) {
  const { access, query = {}, body: requestBody, file, status = 200, content } = details;
  const media = content ?? "application/json";
  const pathParameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: string,
  }));
  const queryParameters = Object.entries(query).map(([name, { description, ...schema }]) => ({
    name,
    in: "query",
    ...(description ? { description } : {}),
    schema,
  }));
  const parameters = [...pathParameters, ...queryParameters];
  const schema = file
    ? {
        type: "object",
        properties: { [file]: { type: "string", format: "binary" } },
        required: [file],
      }
    : requestBody;

  return {
    summary,
    tags: [tag],
    ...(access === "public" ? {} : { security: [{ bearerAuth: [] }] }),
    ...(access && access !== "public" ? { "x-required-role": access } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(schema
      ? {
          requestBody: {
            required: true,
            content: { [file ? "multipart/form-data" : "application/json"]: { schema } },
          },
        }
      : {}),
    responses: {
      ...Object.fromEntries(
        [status].flat().map((code) => [
          code,
          {
            description: OUTCOME[code],
            ...(code === NO_CONTENT
              ? {}
              : { content: { [media]: { schema: content ? { type: "string" } : {} } } }),
          },
        ]),
      ),
      ...(schema || queryParameters.length > 0 ? { 400: error("Invalid request.") } : {}),
      ...(access === "public" ? {} : { 401: error("Not signed in.") }),
      ...(access && access !== "public" ? { 403: error(`Only for the role ${access}.`) } : {}),
      ...(pathParameters.length > 0 ? { 404: error("Not found.") } : {}),
      429: error("Too many requests; see `Retry-After`."),
    },
  };
}

/** Adds the short-form operations to the paths that are described in full. */
export function withShortFormRoutes(paths) {
  const all = Object.fromEntries(
    Object.entries(paths).map(([path, operations]) => [path, { ...operations }]),
  );
  for (const [key, route] of Object.entries(ROUTES)) {
    const [method, path] = key.split(" ");
    if (all[path]?.[method]) {
      throw new Error(`${key} is described twice`);
    }
    all[path] = { ...all[path], [method]: operation(path, route) };
  }
  return all;
}

export const SHORT_FORM_ROUTES = Object.keys(ROUTES);
