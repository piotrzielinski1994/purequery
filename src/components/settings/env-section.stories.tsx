import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvSection } from "@/components/settings/env-section";
import { withFrame, withWorkspace } from "@/test/stories";

const saved = () => Promise.resolve({ ok: true as const });

const meta = {
  title: "Settings/EnvSection",
  component: EnvSection,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] p-4")],
} satisfies Meta<typeof EnvSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithKeys: Story = {
  decorators: [
    withWorkspace({
      rootEnvText: "DB_HOST=localhost\nDB_PASSWORD=secret",
      onRootEnvSave: saved,
    }),
  ],
};

export const Empty: Story = {
  decorators: [withWorkspace({ rootEnvText: "", onRootEnvSave: saved })],
};

export const Unreadable: Story = {
  decorators: [
    withWorkspace({
      rootEnvText: "",
      isRootEnvReadable: false,
      onRootEnvSave: saved,
    }),
  ],
};
