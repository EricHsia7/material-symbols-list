const fs = require('fs');
const path = require('path');
const { readFile, writeTextFile } = require('./files.js');
const { sha256, md5, sha512 } = require('./hash.js');
const textEncoder = new TextEncoder();

async function main() {
  const outputDir = './dist';

  const search_index = await readFile(path.join(outputDir, 'search-index.json'));
  const index = await readFile(path.join(outputDir, 'index.json'));
  const similarity = await readFile(path.join(outputDir, 'similarity.json'));
  const description = await readFile(path.join(outputDir, 'description.json'));

  const manifest = {
    search_index: {
      raw: 'https://erichsia7.github.io/material-symbols-list/search-index.json',
      compressed: 'https://erichsia7.github.io/material-symbols-list/search-index.gz',
      md5: md5(search_index),
      sha256: sha256(search_index),
      sha512: sha512(search_index),
      byte_length: textEncoder.encode(search_index).byteLength
    },
    index: {
      raw: 'https://erichsia7.github.io/material-symbols-list/index.json',
      compressed: 'https://erichsia7.github.io/material-symbols-list/index.gz',
      md5: md5(index),
      sha256: sha256(index),
      sha512: sha512(index),
      byte_length: textEncoder.encode(index).byteLength
    },
    similarity: {
      raw: 'https://erichsia7.github.io/material-symbols-list/similarity.json',
      compressed: 'https://erichsia7.github.io/material-symbols-list/similarity.gz',
      md5: md5(similarity),
      sha256: sha256(similarity),
      sha512: sha512(similarity),
      byte_length: textEncoder.encode(similarity).byteLength
    },
    description: {
      raw: 'https://erichsia7.github.io/material-symbols-list/description.json',
      compressed: 'https://erichsia7.github.io/material-symbols-list/description.gz',
      md5: md5(description),
      sha256: sha256(description),
      sha512: sha512(description),
      byte_length: textEncoder.encode(description).byteLength
    },
    build_time: new Date().toISOString()
  };

  await writeTextFile(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  process.exit(0);
}

main();
