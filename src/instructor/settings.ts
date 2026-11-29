import * as vscode from 'vscode';
import { listModels } from './model';
import type { ModelSettings } from './model';
import { PRESETS } from './presets';
import type { ModelPreset } from './presets';

const KEY = 'brain.apiKey';

interface Choice {
  label: string;
  description?: string;
  detail: string;
  preset?: ModelPreset;
  /** The service that is already set up, so that its address is not asked for again. */
  saved?: boolean;
}

/** Which model Brain talks to, and how to change it. The key lives in VS Code's secret storage, never in a file. */
export class ModelConfig {
  constructor(private readonly secrets: vscode.SecretStorage) {}

  /** Environment variables win over the settings, so that a lesson can be pointed elsewhere without touching them. */
  async read(): Promise<ModelSettings> {
    const settings = vscode.workspace.getConfiguration();
    return {
      apiUrl: process.env.BRAIN_API_URL || settings.get<string>('brain.apiUrl', ''),
      model: process.env.BRAIN_MODEL || settings.get<string>('brain.model', ''),
      apiKey: process.env.BRAIN_API_KEY || await this.secrets.get(KEY) || '',
      thinking: process.env.BRAIN_NO_THINKING ? false : settings.get<boolean>('brain.thinking', true),
    };
  }

  /** A service on this computer does not ask for a key; every other one does. */
  async isReady(): Promise<boolean> {
    const { apiUrl, model, apiKey } = await this.read();
    return Boolean(apiUrl && model && (apiKey || /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/i.test(apiUrl)));
  }

  /**
   * Sets up the model by asking three things: which service, its key, and which of its
   * models. The models are fetched from the service itself, so that their names never
   * have to be known. Returns whether the model is ready afterwards.
   */
  async choose(): Promise<boolean> {
    const current = await this.read();
    const choices: Choice[] = [];
    if (current.apiUrl) {
      choices.push({
        label: `$(arrow-right) ${current.apiUrl}`,
        description: 'the service already set up',
        detail: 'You will be asked for its key, if it needs one, and then which of its models to use.',
        saved: true,
      });
    }
    choices.push(...PRESETS.map((preset): Choice => ({
      label: preset.label,
      detail: preset.apiUrl || 'You will be asked for its address',
      preset,
    })));

    const pick = await vscode.window.showQuickPick(choices, {
      title: 'Brain: which service provides the model?',
      placeHolder: 'You can change this later with "Brain: Choose the model"',
    });
    if (!pick) {
      return this.isReady();
    }

    // 1. The address.
    const preset = pick.preset;
    let apiUrl = pick.saved ? (current.apiUrl as string) : (preset?.apiUrl ?? '');
    if (!apiUrl) {
      const typed = await vscode.window.showInputBox({
        title: 'Brain: the service\'s address',
        prompt: 'As the service documents it for OpenAI-compatible tools, usually ending in /v1.',
        value: current.apiUrl,
        placeHolder: 'https://api.example.com/v1',
        ignoreFocusOut: true,
      });
      if (!typed?.trim()) {
        return false;
      }
      apiUrl = typed;
    }

    // 2. The key, before the model: many services will not say which models they have without it.
    const key = await vscode.window.showInputBox({
      title: 'Brain: the API key',
      prompt: `The key for ${apiUrl.trim()}. It is kept in VS Code's secret storage and never written to a file of yours. Leave it empty if the service does not need one.`,
      password: true,
      ignoreFocusOut: true,
      placeHolder: current.apiKey ? 'Press Enter to keep the key that is already saved' : 'Not needed for a service on this computer',
    });
    if (key === undefined) {
      return false;
    }
    const apiKey = key.trim() || current.apiKey;

    // 3. The model, taken from what the service says it has.
    const listed = await listModels({ apiUrl, apiKey, model: '' }, new AbortController().signal);
    let model = '';
    if (listed.models.length > 0) {
      const choice = await vscode.window.showQuickPick(
        listed.models.map((name) => ({ label: name, description: name === current.model ? 'the one in use' : undefined })),
        {
          title: 'Brain: which model?',
          placeHolder: `${listed.models.length} model${listed.models.length === 1 ? '' : 's'} at ${apiUrl.trim()}. Pick one, or press Escape to type a name.`,
        },
      );
      if (choice) {
        model = choice.label;
      }
    }
    if (!model) {
      const typed = await vscode.window.showInputBox({
        title: 'Brain: which model?',
        prompt: listed.problem
          ? `The service did not list its models (${listed.problem}), so its name has to be typed.`
          : 'The name of a model this service offers, as the service writes it.',
        value: current.apiUrl === apiUrl.trim() ? current.model : preset?.model || '',
        placeHolder: preset?.example,
        ignoreFocusOut: true,
      });
      if (typed === undefined) {
        return false;
      }
      model = typed.trim() || (current.apiUrl === apiUrl.trim() ? current.model : '') || preset?.model || '';
    }

    const settings = vscode.workspace.getConfiguration();
    await settings.update('brain.apiUrl', apiUrl.trim(), vscode.ConfigurationTarget.Global);
    await settings.update('brain.model', model, vscode.ConfigurationTarget.Global);
    if (key.trim()) {
      await this.secrets.store(KEY, key.trim());
    }
    return this.isReady();
  }
}
