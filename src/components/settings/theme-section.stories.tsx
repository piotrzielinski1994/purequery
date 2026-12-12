import type { Meta, StoryObj } from "@storybook/react-vite";
import { ThemeSection } from "@/components/settings/theme-section";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Settings/ThemeSection",
  component: ThemeSection,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] p-4")],
} satisfies Meta<typeof ThemeSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Light: Story = {
  parameters: { settings: { theme: { mode: "light" } } },
};

export const Dark: Story = {
  parameters: { settings: { theme: { mode: "dark" } } },
};

export const System: Story = {
  parameters: { settings: { theme: { mode: "system" } } },
};

export const CustomColors: Story = {
  parameters: {
    settings: {
      theme: {
        mode: "light",
        colors: {
          light: {
            tokens: { primary: "#2563eb", border: "#93c5fd" },
            editor: { keyword: "#c026d3" },
          },
          dark: { tokens: {}, editor: {} },
        },
      },
    },
  },
};
