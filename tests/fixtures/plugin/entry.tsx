import { Box, Text } from '../../../src';
import { rasterBackendName, rasterize } from '../../../src/render/raster';
import { defaultAssetsDir, loadAssets } from '../../../src/runtime/assets';

async function main() {
  await loadAssets(defaultAssetsDir(), (message, level) => console.error(`[${level}] ${message}`));

  const frame = await rasterize(
    <Box style={{ width: 800, height: 480, background: '#000', color: '#fff', fontFamily: 'Geist' }}>
      <Text style={{ fontSize: 40 }}>built plugin</Text>
    </Box>,
  );

  console.log(JSON.stringify({ backend: rasterBackendName(), bytes: frame.length }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
