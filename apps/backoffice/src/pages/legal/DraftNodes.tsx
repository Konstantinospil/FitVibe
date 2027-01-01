import type React from "react";
import { Button } from "../../components/ui/Button";
import { useUiText } from "../../i18n/ui";
import type { LegalDraftNode, LegalStructureChange } from "../../services/api";
import { PassageForm, type DraftContext } from "./PassageForm";

export interface Arranging {
  /** While a text isn't saved or a change is on its way, the structure stays as it is. */
  disabled: boolean;
  /** `part` names the part for a person, for example "Section 2 · Paragraph 1". */
  onArrange: (change: LegalStructureChange, part: string) => void;
}

/** Moves and removes a part, and adds others after it, as far as the server allows. */
const ArrangeControls: React.FC<{ node: LegalDraftNode; label: string; arranging: Arranging }> = ({
  node: { path, canAdd, canMoveUp, canMoveDown, canRemove },
  label,
  arranging: { disabled, onArrange },
}) => {
  const t = useUiText();
  const actions: Array<[boolean, string, LegalStructureChange]> = [
    [canMoveUp, "legal.moveUp", { action: "move", path, direction: "up" }],
    [canMoveDown, "legal.moveDown", { action: "move", path, direction: "down" }],
    ...canAdd.map((kind): [boolean, string, LegalStructureChange] => [
      true,
      `legal.add.${kind}`,
      { action: "add", path, kind },
    ]),
    [canRemove, "legal.removePart", { action: "remove", path }],
  ];
  const offered = actions.filter(([allowed]) => allowed);
  if (offered.length === 0) {
    return null;
  }
  return (
    <details>
      <summary className="text-secondary text-08">{t("legal.arrange", { part: label })}</summary>
      <div className="flex flex--wrap flex--gap-sm">
        {offered.map(([, key, change]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            aria-label={`${t(key)}: ${label}`}
            onClick={() => onArrange(change, label)}
          >
            {t(key)}
          </Button>
        ))}
      </div>
    </details>
  );
};

interface Props {
  nodes: LegalDraftNode[];
  /** The name of the part that holds these, in front of their own. */
  parent?: string;
  /** Shows only parts whose name or text has this in it. */
  wanted: string;
  draft: DraftContext;
  arranging: Arranging;
}

const DraftNodes: React.FC<Props> = ({ nodes, parent, wanted, draft, arranging }) => {
  const t = useUiText();

  const named = (siblings: LegalDraftNode[], prefix?: string) =>
    siblings.map((node, index) => {
      const number = siblings.slice(0, index + 1).filter(({ kind }) => kind === node.kind).length;
      // The texts of the cookie dialog have a fixed place, so each has a name of its own.
      const own =
        node.kind === "dialogText"
          ? t(`legal.${node.path}`)
          : t(`legal.part.${node.kind}`, { number });
      return { node, label: prefix ? `${prefix} · ${own}` : own };
    });
  const isWanted = ({ node, label }: ReturnType<typeof named>[number]): boolean =>
    `${label} ${node.value ?? ""}`.toLowerCase().includes(wanted) ||
    named(node.children ?? [], label).some(isWanted);

  return named(nodes, parent)
    .filter(isWanted)
    .map(({ node, label }) => {
      const arrange = <ArrangeControls node={node} label={label} arranging={arranging} />;
      if (node.value !== undefined) {
        return (
          <div key={node.path} data-legal-path={node.path} className="grid grid--gap-xs">
            <PassageForm
              key={`${draft.documentType} ${draft.language} ${node.value}`}
              draft={draft}
              passage={{ path: node.path, value: node.value }}
              label={label}
            />
            {arrange}
          </div>
        );
      }
      const parts = (
        <DraftNodes
          nodes={node.children ?? []}
          parent={label}
          wanted={wanted}
          draft={draft}
          arranging={arranging}
        />
      );
      return node.kind === "section" || node.kind === "dialog" ? (
        <section
          key={node.path}
          data-legal-path={node.path}
          aria-label={label}
          className="card-content grid grid--gap-md"
        >
          <h3>{label}</h3>
          {node.kind === "dialog" ? <p>{t("legal.dialogHelp")}</p> : null}
          {arrange}
          {parts}
        </section>
      ) : (
        <div key={node.path} data-legal-path={node.path} className="grid grid--gap-md">
          {parts}
          {arrange}
        </div>
      );
    });
};

export default DraftNodes;
