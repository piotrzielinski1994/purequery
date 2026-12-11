import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DataGrid } from "@/components/workspace/data-grid";

const noop = () => {};
const alwaysFalse = () => false;
const columns = ["name", "count", "active", "note"];
const rows = [
  ["Ann", "3", "true", null],
  ["Bob", "12", "false", "x"],
];

function renderGrid(props?: {
  onSortColumn?: (column: string) => void;
  columnTypes?: Record<string, string>;
}) {
  return render(
    <DataGrid
      columns={columns}
      rows={rows}
      selectedRows={new Set()}
      onSelectRow={noop}
      editable={false}
      editValueAt={(rowIndex, column) =>
        rows[rowIndex]?.[columns.indexOf(column)] ?? null
      }
      isDirtyAt={alwaysFalse}
      onCommitEdit={noop}
      sort={null}
      onSortColumn={props?.onSortColumn}
      columnMeta={{
        name: { dataType: "varchar", nullable: true, isPrimaryKey: false },
      }}
      columnTypes={props?.columnTypes}
      shortcuts={{}}
    />,
  );
}

const headerCell = (label: string) =>
  screen.getByText(label).closest("th") as HTMLElement;

describe("grid column layout", () => {
  it("should use a fixed table layout sized to the sum of the column widths", () => {
    renderGrid();
    const table = screen.getByRole("table");
    const total = ["name", "count", "active", "note"]
      .map((label) => Number.parseFloat(headerCell(label).style.width))
      .reduce((sum, width) => sum + width, 0);

    expect(table.className).toContain("table-fixed");
    expect(Number.parseFloat(table.style.width)).toBe(total);
  });

  it("should shrink a column when its resize handle is dragged left", () => {
    renderGrid();
    const before = Number.parseFloat(headerCell("name").style.width);

    fireEvent.mouseDown(screen.getByTestId("resize-name"), { clientX: 200 });
    fireEvent.mouseMove(document, { clientX: 180 });
    fireEvent.mouseUp(document, { clientX: 180 });

    expect(Number.parseFloat(headerCell("name").style.width)).toBe(before - 20);
  });

  it("should not toggle the sort when a resize drag ends over the header", async () => {
    const onSort = vi.fn();
    renderGrid({ onSortColumn: onSort });

    fireEvent.mouseDown(screen.getByTestId("resize-name"), { clientX: 200 });
    fireEvent.mouseMove(document, { clientX: 260 });
    fireEvent.mouseUp(headerCell("name"), { clientX: 260 });
    fireEvent.click(headerCell("name"));
    expect(onSort).not.toHaveBeenCalled();

    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(headerCell("name"));
    expect(onSort).toHaveBeenCalledWith("name");
  });
});

describe("grid cell colouring by column type", () => {
  it("should colour cells by the column meta type and the result column types", () => {
    renderGrid({
      columnTypes: { count: "int4", active: "bool", note: "text" },
    });

    expect(screen.getByText("Ann").className).toContain("text-green-600");
    expect(screen.getByText("12").className).toContain("text-blue-600");
    expect(screen.getByText("false").className).toContain("text-orange-600");
    expect(screen.getByText("x").className).toContain("text-green-600");
  });

  it("should keep a NULL cell muted instead of the type colour", () => {
    renderGrid({ columnTypes: { note: "text" } });

    expect(screen.getByText("[NULL]").className).toContain(
      "text-muted-foreground",
    );
  });

  it("should leave cells of an unknown type uncoloured", () => {
    renderGrid();

    expect(screen.getByText("12").className).not.toMatch(/text-(blue|green)/);
  });
});
