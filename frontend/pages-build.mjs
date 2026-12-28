import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';

// Only the public lighting dataset is distributed, not any user's trip data.
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('schema.sql','utf8'));
const lamps = db.prepare('SELECT lng,lat,count FROM streetlights').all();
db.close();
if (!lamps.length) throw new Error('조명 자료가 비어 있어요.');
writeFileSync('dist/lamps.json',JSON.stringify(lamps));
const html=readFileSync('dist/index.html','utf8').replaceAll('https://ongil-walk-test.baze.cloud/', 'https://junjjang1008180-coder.github.io/silverp/');
writeFileSync('dist/index.html',html);
writeFileSync('dist/.nojekyll','');
