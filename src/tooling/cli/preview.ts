import { Command, InvalidArgumentError, Option } from '@commander-js/extra-typings';
import { startPreview } from '../preview';

function parsePort(value: string): number {
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new InvalidArgumentError('expected a port between 1 and 65535.');
  }

  return port;
}

export function previewCommand() {
  return new Command('preview')
    .description('open the browser preview of a screen, with the device buttons')
    .argument('<entry>', 'module whose default export is the screen component')
    .addOption(new Option('-p, --port <port>', 'port of the preview server').argParser(parsePort).default(5173))
    .action(async (entry, options) => {
      await startPreview({ entry, port: options.port });
    });
}
