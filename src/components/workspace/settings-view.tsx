import {
  ScrollArea,
  ShortcutsSection,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  UpdatesSection,
  useUpdater,
} from "@pziel/pureui";
import { useState } from "react";
import { toast } from "sonner";
import { EnvSection } from "@/components/settings/env-section";
import { RowLimitSection } from "@/components/settings/row-limit-section";
import { ThemeSection } from "@/components/settings/theme-section";
import {
  PANE_TABS_LIST,
  PANE_TABS_TRIGGER,
} from "@/components/workspace/pane-tabs";
import {
  SETTINGS_SECTIONS,
  type SettingsSection,
} from "@/lib/settings/settings";
import { useSettings } from "@/lib/settings/settings-context";
import { SHORTCUT_ACTIONS, type ShortcutScope } from "@/lib/shortcuts/registry";
import { findConflict, resolveShortcuts } from "@/lib/shortcuts/resolve";
import { createSonnerUpdateToastSink } from "@/lib/updater/update-toast-sink";

const SCOPE_LABELS: Record<ShortcutScope, string> = {
  global: "Global",
  tab: "Tabs",
  grid: "Data grid",
  tree: "Sidebar",
  editor: "Query editor",
};

const SCOPE_ORDER: ShortcutScope[] = [
  "global",
  "tab",
  "grid",
  "tree",
  "editor",
];

function ShortcutSettings() {
  const {
    settings,
    addShortcut,
    removeShortcut,
    replaceShortcut,
    resetShortcut,
  } = useSettings();

  const groups = SCOPE_ORDER.map((scope) => ({
    label: SCOPE_LABELS[scope],
    actions: SHORTCUT_ACTIONS.filter((action) => action.scope === scope),
  }));

  return (
    <ShortcutsSection
      actions={SHORTCUT_ACTIONS}
      effective={resolveShortcuts(settings.shortcuts)}
      overrides={settings.shortcuts}
      store={{
        add: addShortcut,
        remove: removeShortcut,
        replace: replaceShortcut,
        reset: resetShortcut,
      }}
      findConflict={findConflict}
      groups={groups}
      help={
        <>
          Press Edit and type a new combination. Escape cancels recording, so it
          cannot be assigned.
        </>
      }
    />
  );
}

const SECTION_BODY = "max-w-3xl p-6";

export function SettingsView() {
  const { settings, saveSettingsSection } = useSettings();
  const { controller, getVersion } = useUpdater();
  const [sink] = useState(createSonnerUpdateToastSink);
  const stored = settings.settingsSection;
  const section: SettingsSection =
    stored && SETTINGS_SECTIONS.includes(stored) ? stored : "theme";

  return (
    <Tabs
      value={section}
      onValueChange={(next) => saveSettingsSection(next as SettingsSection)}
      className="flex h-full flex-col gap-0"
    >
      <div className="flex h-10.25 items-stretch overflow-x-auto border-b bg-muted/30">
        <TabsList aria-label="Settings sections" className={PANE_TABS_LIST}>
          <TabsTrigger value="theme" className={PANE_TABS_TRIGGER}>
            Theme
          </TabsTrigger>
          <TabsTrigger value="row-limit" className={PANE_TABS_TRIGGER}>
            Row limit
          </TabsTrigger>
          <TabsTrigger value="env" className={PANE_TABS_TRIGGER}>
            Env
          </TabsTrigger>
          <TabsTrigger value="shortcuts" className={PANE_TABS_TRIGGER}>
            Shortcuts
          </TabsTrigger>
          <TabsTrigger value="updates" className={PANE_TABS_TRIGGER}>
            Updates
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="theme" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className={SECTION_BODY}>
            <ThemeSection />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="row-limit" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className={SECTION_BODY}>
            <RowLimitSection />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="env" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <EnvSection />
        </ScrollArea>
      </TabsContent>
      <TabsContent value="shortcuts" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className={SECTION_BODY}>
            <ShortcutSettings />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="updates" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className={SECTION_BODY}>
            <UpdatesSection
              controller={controller}
              getVersion={getVersion}
              sink={sink}
              notify={{ info: toast, error: toast.error }}
            />
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  );
}
