import { type CANCEL_SYMBOL, cancel, intro, isCancel, outro, text } from '@clack/prompts';
import { Command, InvalidArgumentError, Option } from '@commander-js/extra-typings';
import { initPlugin, pluginName } from '../init';

// The app's rule (SDK manifest.schema.json); a reverse domain is only advised.
const MANIFEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

interface InitAnswers {
  dir: string;
  id: string;
}

function idError(id: string): string | undefined {
  if (!MANIFEST_ID.test(id)) {
    return 'expected 1-64 letters, digits, ".", "_" or "-", like com.example.my-plugin.';
  }

  return undefined;
}

function parseId(value: string): string {
  const error = idError(value);

  if (error) {
    throw new InvalidArgumentError(error);
  }

  return value;
}

function folderError(dir: string): string | undefined {
  if (!dir) {
    return 'a folder name is required.';
  }

  try {
    pluginName(dir);
  } catch (error) {
    return (error as Error).message;
  }

  return undefined;
}

function defaultId(dir: string): string {
  return `com.example.${pluginName(dir)}`;
}

function exitIfCancelled(value: string | typeof CANCEL_SYMBOL): string {
  if (isCancel(value)) {
    cancel('cancelled.');
    process.exit(1);
  }

  return value;
}

async function askAnswers(): Promise<InitAnswers> {
  intro('slashvibe-react init');

  const dir = exitIfCancelled(
    await text({
      message: 'Folder of the new plugin',
      placeholder: 'my-plugin',
      validate: (value) => folderError(value ?? ''),
    }),
  );

  const suggestedId = defaultId(dir);
  const id = exitIfCancelled(
    await text({
      message: 'Manifest id (it can never change after the first release)',
      placeholder: suggestedId,
      defaultValue: suggestedId,
      validate: (value) => (value ? idError(value) : undefined),
    }),
  );

  return { dir, id };
}

function printNextSteps(dir: string, files: string[], id: string): void {
  console.log(`created ${dir}: ${files.join(', ')}`);

  const steps = [
    '',
    'next:',
    `  cd ${dir}`,
    '  bun add react react-dom @nathacks/slashvibe-react',
    '  bun add slashvibe@file:<your SlashVibe_APP checkout>/sdk/node',
    '  bun add -d typescript @types/bun @types/react',
    '  bun run preview',
  ];

  if (id.startsWith('com.example.')) {
    steps.push('', `Change the manifest id (${id}) to a domain you own before you release: it can never change after.`);
  }

  console.log(steps.join('\n'));
}

async function runInit(dirArgument: string | undefined, options: { id?: string }): Promise<void> {
  if (!dirArgument && !process.stdin.isTTY) {
    throw new Error('slashvibe-react: init needs a folder when it does not run in a terminal');
  }

  const answers = dirArgument ? undefined : await askAnswers();
  const dir = dirArgument ?? (answers as InitAnswers).dir;
  const id = options.id ?? answers?.id ?? defaultId(dir);

  const files = initPlugin(dir, { id });

  if (answers) {
    outro('plugin created');
  }

  printNextSteps(dir, files, id);
}

export function initCommand() {
  return new Command('init')
    .description('create a plugin project from the template (asks for the folder when it is missing)')
    .argument('[dir]', 'folder to create, must be empty')
    .addOption(new Option('--id <id>', 'manifest id, a reverse domain you own').argParser(parseId))
    .action(runInit);
}
