import type React from "react";

const CELL_STYLE = { padding: "var(--space-sm)", textAlign: "start" } as const;

export interface DataTableRow {
  id: string;
  /** The first cell names the row. */
  cells: readonly [React.ReactNode, ...React.ReactNode[]];
}

/** A plain table that scrolls sideways on its own instead of widening the page. */
export const DataTable: React.FC<{
  columns: readonly string[];
  rows: readonly DataTableRow[];
}> = ({ columns, rows }) => (
  <div style={{ overflowX: "auto" }}>
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col" style={CELL_STYLE}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, cells: [name, ...cells] }) => (
          <tr key={id}>
            <th scope="row" style={CELL_STYLE}>
              {name}
            </th>
            {cells.map((cell, index) => (
              <td key={columns[index + 1]} style={CELL_STYLE}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
