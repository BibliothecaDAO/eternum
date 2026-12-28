import { GameIcon } from "./GameIcon";
import type { ComponentProps } from "react";

export function PipeTable({
  headers,
  icons,
  children,
}: {
  headers: readonly string[];
  icons?: readonly ComponentProps<typeof GameIcon>["name"][];
  children: string;
}) {
  const rows = children
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" | "));
  return (
    <div className="docs-table">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, rowIndex) => (
            <tr key={cells[0] ?? rowIndex}>
              {cells.map((cell, cellIndex) => (
                <td key={cellIndex} data-label={headers[cellIndex]}>
                  {cellIndex === 0 && icons?.[rowIndex] && (
                    <>
                      <GameIcon name={icons[rowIndex]} />{" "}
                    </>
                  )}
                  {cellIndex === 1 ? <strong>{cell}</strong> : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
