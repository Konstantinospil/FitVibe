import type { TFunction } from "i18next";
import type { BadgeDefinition } from "../../services/api";

/**
 * A badge's name and description in the app's language. The strings come with the
 * `badges` bundle; a badge added to the catalogue later shows the server's text.
 */
export const badgeText = (
  t: TFunction,
  badge: Pick<BadgeDefinition, "code" | "name" | "description">,
) => ({
  name: t(`badges.items.${badge.code}.name`, { defaultValue: badge.name }),
  description: t(`badges.items.${badge.code}.description`, { defaultValue: badge.description }),
});
