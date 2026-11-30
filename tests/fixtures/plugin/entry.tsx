import { Text } from '../../../src';
import { createDomRoot } from '../../../src/render/dom';
import { rasterBackendName, rasterize } from '../../../src/render/raster';
import { toScreen } from '../../../src/render/translate';
import { defaultAssetsDir, loadAssets } from '../../../src/runtime/assets';

async function main() {
  await loadAssets(defaultAssetsDir(), (message, level) => console.error(`[${level}] ${message}`));

  const root = createDomRoot(() => {});
  root.render(
    <div className="screen">
      <style>
        {'.screen { width: 800px; height: 480px; background-color: #000; color: #fff; font-family: Geist; }'}
      </style>
      <Text style={{ fontSize: 40 }}>built plugin</Text>
    </div>,
  );
  await new Promise((resolve) => setTimeout(resolve, 10));

  const screen = toScreen(root.container);

  if (!screen) {
    throw new Error('no screen');
  }

  const frame = await rasterize(screen);

  console.log(JSON.stringify({ backend: rasterBackendName(), bytes: frame.length }));
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
