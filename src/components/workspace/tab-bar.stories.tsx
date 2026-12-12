import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Tab, TabBar } from "@/components/workspace/tab-bar";
import { withFrame } from "@/test/stories";

function TabBarDemo({
  labels,
  closable = false,
}: {
  labels: string[];
  closable?: boolean;
}) {
  const [active, setActive] = useState(labels[0]);
  return (
    <TabBar
      ariaLabel="Demo tabs"
      trailing={
        closable ? (
          <button
            type="button"
            aria-label="New tab"
            className="shrink-0 px-2 text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-4" />
          </button>
        ) : undefined
      }
    >
      {labels.map((label) => (
        <Tab
          key={label}
          isActive={active === label}
          onSelect={() => setActive(label)}
          trailing={
            closable ? (
              <X aria-label={`Close ${label}`} className="size-3.5" />
            ) : undefined
          }
        >
          {label}
        </Tab>
      ))}
    </TabBar>
  );
}

const meta = {
  title: "Workspace/TabBar",
  component: TabBar,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] border")],
  args: { ariaLabel: "Demo tabs", children: null },
} satisfies Meta<typeof TabBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Sections: Story = {
  render: () => (
    <TabBarDemo labels={["SQL", "Views", "Script", "Variables", "Settings"]} />
  ),
};

export const ClosableTabs: Story = {
  render: () => (
    <TabBarDemo labels={["app_db", "users", "orders"]} closable={true} />
  ),
};

export const Overflow: Story = {
  decorators: [withFrame("w-80")],
  render: () => (
    <TabBarDemo
      labels={[
        "users",
        "orders",
        "accounts",
        "audit_log",
        "empty_audit",
        "sessions",
      ]}
      closable={true}
    />
  ),
};
