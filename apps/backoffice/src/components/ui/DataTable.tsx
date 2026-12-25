import type React from "react";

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
  <div className="data-table-scroll">
    <table className="data-table data-table--padded data-table--compact">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, cells: [name, ...cells] }) => (
          <tr key={id}>
            <th scope="row">{name}</th>
            {cells.map((cell, index) => (
              <td key={columns[index + 1]}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
