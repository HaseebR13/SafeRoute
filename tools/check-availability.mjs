import { writeFile } from 'node:fs/promises';
import { observe } from './availability-probe.mjs';

const [origin = 'http://127.0.0.1:5081', report, count = '13', intervalMs = '5000'] = process.argv.slice(2);
try {
  const result = await observe(origin, Number(count), Number(intervalMs));
  const json = JSON.stringify(result, null, 2) + '\n';
  if (report) await writeFile(report, json);
  console.log(json);
  if (result.passed !== result.total) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
