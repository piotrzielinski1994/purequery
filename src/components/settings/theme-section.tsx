import {
  APP_TOKENS,
  applyDefaults,
  DEFAULT_THEME_COLORS,
  diffOverrides,
  EDITOR_TOKENS,
  parseThemeColors,
  ThemeModePicker,
  useIsPaneFocused,
} from "@pziel/pureui";
import CodeMirror from "@uiw/react-codemirror";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeSchemaExtensions } from "@/components/workspace/schema-intellisense";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { themeColorsJsonSchema } from "@/lib/config-schema/json-schemas";
import { useSettings } from "@/lib/settings/settings-context";

function ColorEditor() {
  const { settings, saveThemeColors } = useSettings();
  const { registerActiveEditor } = useWorkspace();
  const isPaneFocused = useIsPaneFocused();
  const effective = applyDefaults(settings.theme.colors, DEFAULT_THEME_COLORS);
  const saved = JSON.stringify(effective, null, 2);
  const [text, setText] = useState(saved);

  const [seed, setSeed] = useState(saved);
  if (seed !== saved) {
    setSeed(saved);
    setText(saved);
  }

  const parsed = parseThemeColors(text);
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = () => {
      if (parsed !== null) {
        saveThemeColors(
          diffOverrides(
            parsed,
            DEFAULT_THEME_COLORS,
            APP_TOKENS,
            EDITOR_TOKENS,
          ),
        );
      }
    };
  }, [parsed, saveThemeColors]);

  const isDirty = text !== saved;
  const canSave = parsed !== null;
  useEffect(() => {
    if (!isPaneFocused) {
      return;
    }
    registerActiveEditor({
      scope: { kind: "theme" },
      isDirty,
      canSave,
      save: () => saveRef.current(),
    });
    return () => registerActiveEditor(null);
  }, [isDirty, canSave, isPaneFocused, registerActiveEditor]);

  const extensions = useMemo(
    () => makeSchemaExtensions(themeColorsJsonSchema),
    [],
  );

  return (
    <CodeMirror
      value={text}
      onChange={setText}
      theme="none"
      extensions={extensions}
      height="100%"
      className="h-full text-xs"
    />
  );
}

// Fills the section body: fixed top matter (mode + copy), then the color editor
// grows to consume the rest of the height.
export function ThemeSection() {
  const { settings, saveThemeMode } = useSettings();
  const mode = settings.theme.mode;

  return (
    <section className="flex h-full min-h-0 flex-col gap-1 p-6">
      <h2 className="text-lg font-medium">Theme</h2>
      <p className="text-sm text-muted-foreground">
        Choose the app appearance, or follow your OS preference.
      </p>
      <ThemeModePicker
        value={mode}
        onValueChange={saveThemeMode}
        className="mt-2"
      />
      <p className="mt-4 text-sm text-muted-foreground">
        Customize colors per mode. Each token shows its current value; edit a
        value to override it, or set it back to the default to clear the
        override. Save with the save shortcut.
      </p>
      <div className="mt-2 min-h-0 flex-1 border border-border">
        <ColorEditor />
      </div>
    </section>
  );
}
