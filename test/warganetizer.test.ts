import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rapikanTiktok, tandaiTiktok } from '../src/lib/warganetizer/tiktok';
import { umpatanDi } from '../src/lib/warganetizer/saringan';
import { outputProblem } from '../src/lib/llm';

test('rapikanTiktok: huruf kecil di awal, tanpa titik akhir', () => {
  assert.equal(rapikanTiktok('Ternyata kuncinya di air rebusan.'), 'ternyata kuncinya di air rebusan');
  assert.equal(rapikanTiktok('Malah enakan yang pedes!'), 'malah enakan yang pedes');
  assert.equal(rapikanTiktok('Serius ini?'), 'serius ini?');
  assert.equal(rapikanTiktok('nunggu lanjutannya...'), 'nunggu lanjutannya...');
});

test('rapikanTiktok: singkatan huruf besar dan SKIP dibiarkan', () => {
  assert.equal(rapikanTiktok('BPOM udah cek belum'), 'BPOM udah cek belum');
  assert.equal(rapikanTiktok('SKIP'), 'SKIP');
  assert.equal(rapikanTiktok(''), '');
});

test('rapikanTiktok: satu emoji di ujung, tanpa tagar dan emoji presentasi', () => {
  assert.equal(rapikanTiktok('Parah sih ini. 😭😂✨'), 'parah sih ini 😭');
  assert.equal(rapikanTiktok('relate bgt😭😭😭'), 'relate bgt😭😭😭');
  assert.equal(rapikanTiktok('🚀 Mantap kak #jamu #sehat'), 'mantap kak');
});

test('tandaiTiktok: komentar pendek yang wajar lolos', () => {
  assert.deepEqual(tandaiTiktok('ternyata kuncinya di air rebusan😭'), []);
  assert.deepEqual(tandaiTiktok('kunyitnya direbus brp lama kak?', 'reply'), []);
});

test('tandaiTiktok: bentuk yang bukan komentar TikTok ditandai', () => {
  const panjang = 'Jamu kunyit asam merupakan minuman tradisional yang sudah dikenal sejak lama dan dipercaya membantu menjaga daya tahan tubuh. Selain itu, rasanya segar. Namun demikian, takarannya harus pas. Yuk coba di rumah!';
  const nama = tandaiTiktok(panjang).map((t) => t.nama).join(' | ');
  assert.match(nama, /terlalu panjang/);
  assert.match(nama, /kata baku tulis/);
  assert.match(nama, /ajakan/);
  assert.match(tandaiTiktok('Halo guys, ini mantul bangettt sihhh').map((t) => t.nama).join(' | '), /salam pembuka.*slang basi|slang basi.*salam pembuka/s);
  assert.match(tandaiTiktok('enak bangettt parahhh').map((t) => t.nama).join(' '), /dipanjangkan/);
});

test('saringan: umpatan dan kata terlarang dikenali, kata biasa tidak', () => {
  assert.deepEqual(umpatanDi('enak bgt anjirrr'), ['anjir']);
  assert.deepEqual(umpatanDi('cocok banget, gila enaknya'), []);
  assert.equal(outputProblem('gila sih enak bgt', 'x'), '');
  assert.match(outputProblem('goblok yang bikin', 'x'), /umpatan/);
});
