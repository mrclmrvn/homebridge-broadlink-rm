import { editor } from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/features/register.all.js';
import 'monaco-editor/language/json/monaco.contribution.js';

const base = document.currentScript.src;
globalThis.MonacoEnvironment = {
  getWorker(_moduleId, label) {
    const filename = label === 'json' ? 'json-worker.js' : 'editor-worker.js';
    return new Worker(new URL(filename, base));
  }
};

globalThis.createBroadlinkCommandEditor = (container, value, darkMode, options = {}) => editor.create(container, {
  value,
  language: 'json',
  theme: darkMode ? 'vs-dark' : 'vs',
  ariaLabel: 'IR/RF command data (JSON)',
  automaticLayout: true,
  wordWrap: 'off',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  tabSize: 2,
  ...options
});

globalThis.createBroadlinkDiffEditor = (container, original, modified, darkMode) => {
  const originalModel = editor.createModel(original, 'json');
  const modifiedModel = editor.createModel(modified, 'json');
  let diff;
  try {
    diff = editor.createDiffEditor(container, {
      theme: darkMode ? 'vs-dark' : 'vs',
      readOnly: true,
      originalEditable: false,
      renderSideBySide: true,
      useInlineViewWhenSpaceIsLimited: false,
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false
    });
    diff.setModel({ original: originalModel, modified: modifiedModel });
    diff.getOriginalEditor().updateOptions({ ariaLabel: 'Original configuration JSON' });
    diff.getModifiedEditor().updateOptions({ ariaLabel: 'Pending configuration JSON' });
  } catch (error) {
    diff?.dispose();
    originalModel.dispose();
    modifiedModel.dispose();
    throw error;
  }
  return {
    setValues(before, after) {
      originalModel.setValue(before);
      modifiedModel.setValue(after);
    },
    layout() { diff.layout(); },
    dispose() {
      diff.dispose();
      originalModel.dispose();
      modifiedModel.dispose();
    }
  };
};
