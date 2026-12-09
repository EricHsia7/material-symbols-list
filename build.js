const fs = require('fs');
const path = require('path');
const { makeDirectory, writeTextFile, getFiles, readFile } = require('./files.js');
const { default: emojiRegex } = require('emoji-regex');
const { splitByDelimiter, joinByDelimiters } = require('./split.js');
const { gzipSync } = require('fflate');

const stats = {
  symbols_count: 0,
  keywords_count: 0,
  synonymies_coverage: 0,
  descriptions_coverage: 0
};

async function buildIndex(tagFiles, versions, outputDir) {
  const list = [];
  for (const file of tagFiles) {
    const extension = path.extname(file.path.name);
    const symbolName = path.basename(file.path.name, extension);
    if (!versions.hasOwnProperty(symbolName)) continue;
    list.push(symbolName);
  }
  // index
  const jsonString = JSON.stringify({ list: list.join(',') });

  // output index.json
  await writeTextFile(path.join(outputDir, 'index.json'), jsonString);

  // output index.gz
  const compressedData = gzipSync(new TextEncoder().encode(jsonString));
  await fs.promises.writeFile(path.join(outputDir, 'index.gz'), Buffer.from(compressedData));

  // report stats
  stats.symbols_count = list.length;
}

async function buildSearchIndex(tagFiles, synonymyFiles, versions, timestamps, outputDir) {
  const frequencyMap = {};
  const symbols = {};
  for (const file of tagFiles) {
    const extension = path.extname(file.path.name);
    const symbolName = path.basename(file.path.name, extension);
    if (!versions.hasOwnProperty(symbolName)) continue;
    const content = await readFile(file.path.full);
    const fileNameWords = symbolName.split('_');
    const fileContentWords = content.split(/[\n\s]+/g).filter((e) => e !== '');
    const allWords = fileNameWords.concat(fileContentWords).map((e) => e.toLowerCase());
    // Keep the semantic frequency
    for (const word of allWords) {
      if (!frequencyMap.hasOwnProperty(word)) {
        frequencyMap[word] = 0;
      }
      frequencyMap[word]++;
    }
    // Deduplicate
    const allWordsUnique = [];
    for (const word of allWords) {
      if (allWordsUnique.indexOf(word) < 0) {
        allWordsUnique.push(word);
      }
    }
    symbols[symbolName] = allWordsUnique;
  }

  let synonymiesCount = 0;
  for (const file of synonymyFiles) {
    const extension = path.extname(file.path.name);
    const symbolName = path.basename(file.path.name, extension);
    if (!versions.hasOwnProperty(symbolName)) continue;
    const content = await readFile(file.path.full);
    const fileContentWords = content
      .split(/[;,\n\s\_\/\-]+/g)
      .filter((e) => e !== '' && !/\[[a-z0-9]+|(->)|[\u4E00-\u9FFF]+|[\~\*\{\}\!\#\@\$\`\>\<\(\)\[\]]{1,}/gi.test(e) && !emojiRegex().test(e) && /^[a-z0-9]+$/gi.test(e))
      .map((e) => e.replace(/\p{Cc}/gu, '').toLowerCase());

    // Keep the semantic frequency
    for (const word of fileContentWords) {
      if (!frequencyMap.hasOwnProperty(word)) {
        frequencyMap[word] = 0;
      }
      frequencyMap[word]++;
    }

    if (symbols.hasOwnProperty(symbolName)) {
      for (const word of fileContentWords) {
        // Deduplicate
        if (symbols[symbolName].indexOf(word) < 0) {
          symbols[symbolName].push(word);
        }
      }
    }

    if (timestamps.hasOwnProperty(symbolName)) {
      if (timestamps[symbolName][0] > 0) {
        synonymiesCount++;
      }
    }
  }

  const words = [];
  for (const word in frequencyMap) {
    words.push([word, frequencyMap[word]]);
  }
  words.sort(function (a, b) {
    return b[1] - a[1];
  });

  const dictionary = words.map((e) => e[0]);
  const result = {
    dictionary: dictionary.join(','),
    symbols: {}
  };
  for (const symbolKey in symbols) {
    // Keep proabilities calculated by the models
    const keywords = symbols[symbolKey];
    for (let i = keywords.length - 1; i >= 0; i--) {
      keywords.splice(i, 1, dictionary.indexOf(keywords[i]).toString(36));
    }
    const symbolNameComponents = symbolKey.split('_');
    for (let i = symbolNameComponents.length - 1; i >= 0; i--) {
      symbolNameComponents.splice(i, 1, dictionary.indexOf(symbolNameComponents[i]).toString(36));
    }
    result.symbols[symbolNameComponents.join('_')] = keywords.join(',');
  }

  // search-index
  const jsonString = JSON.stringify(result);

  // output search-index.json
  await writeTextFile(path.join(outputDir, 'search-index.json'), jsonString);

  // output search-index.gz
  const compressedData = gzipSync(new TextEncoder().encode(jsonString));
  await fs.promises.writeFile(path.join(outputDir, 'search-index.gz'), Buffer.from(compressedData));

  // report stats
  stats.keywords_count = dictionary.length;
  stats.synonymies_coverage = Math.round((synonymiesCount / stats.symbols_count) * 100) / 100;
}

async function buildDescription(descriptionFiles, versions, timestamps, outputDir) {
  const legalDelimiters = [' ', ',', '.', `"`, `'`, '-', '_', '—', '(', ')', ':'];
  const frequencyMap = {};
  const descriptions = {};
  let descriptionsCount = 0;
  for (const file of descriptionFiles) {
    const extension = path.extname(file.path.name);
    const symbolName = path.basename(file.path.name, extension);

    if (!versions.hasOwnProperty(symbolName)) continue;

    const content = await readFile(file.path.full);
    if (content.trim().length === 0) continue;
    if (/<channel\|>/gm.test(content)) continue;

    const symbolNameComponents = symbolName.split('_');
    const splitWords = splitByDelimiter(content, legalDelimiters);
    descriptions[symbolName] = { words: splitWords.result, delimiters: splitWords.delimiters };
    for (const word of splitWords.result) {
      if (!frequencyMap.hasOwnProperty(word)) {
        frequencyMap[word] = 0;
      }
      frequencyMap[word]++;
    }
    for (const word of symbolNameComponents) {
      if (!frequencyMap.hasOwnProperty(word)) {
        frequencyMap[word] = 0;
      }
      frequencyMap[word]++;
    }

    if (timestamps.hasOwnProperty(symbolName)) {
      if (timestamps[symbolName][1] > 0) {
        descriptionsCount++;
      }
    }
  }

  const allWords = [];
  for (const word in frequencyMap) {
    allWords.push([word, frequencyMap[word]]);
  }
  allWords.sort(function (a, b) {
    return b[1] - a[1];
  });
  const dictionary = allWords.map((e) => e[0]);

  const result = { dictionary: dictionary.join(','), delimiters: legalDelimiters, descriptions: {} };

  for (const symbolName in descriptions) {
    const { words, delimiters } = descriptions[symbolName];
    for (let i = words.length - 1; i >= 0; i--) {
      words.splice(i, 1, dictionary.indexOf(words[i]).toString(36));
    }

    const symbolNameComponents = symbolName.split('_');
    for (let i = symbolNameComponents.length - 1; i >= 0; i--) {
      symbolNameComponents.splice(i, 1, dictionary.indexOf(symbolNameComponents[i]).toString(36));
    }
    const symbolKey = symbolNameComponents.join('_');

    result.descriptions[symbolKey] = joinByDelimiters(words, delimiters);
  }

  // description
  const jsonString = JSON.stringify(result);

  // output description.json
  await writeTextFile(path.join(outputDir, 'description.json'), jsonString);

  // output description.gz
  const compressedData = gzipSync(new TextEncoder().encode(jsonString));
  await fs.promises.writeFile(path.join(outputDir, 'description.gz'), Buffer.from(compressedData));

  // report stats
  stats.descriptions_coverage = Math.round((descriptionsCount / stats.symbols_count) * 100) / 100;
}

async function buildStats(versions, timestamps, outputDir) {
  // output stats.json
  await writeTextFile(path.join(outputDir, 'stats.json'), JSON.stringify(stats, null, 2));
}

async function buildTypescriptFile(descriptionFiles, versions, outputDir) {
  const descriptions = new Map();
  for (const file of descriptionFiles) {
    const extension = path.extname(file.path.name);
    const symbolName = path.basename(file.path.name, extension);
    const content = await readFile(file.path.full);
    if (content.trim().length === 0) continue;
    if (/<channel\|>/gm.test(content)) continue;
    descriptions.set(symbolName, content);
  }
  const list = [];
  for (const symbolName in versions) {
    if (descriptions.has(symbolName)) {
      list.push([symbolName, descriptions.get(symbolName)]);
    } else {
      list.push([symbolName, 'No description.']);
    }
  }

  // typescript
  const typeString = `export type MaterialSymbol = ${list.map((e) => `'${e[0]}'`).join('\n | ')};\n\nexport enum MaterialSymbolList {\n${list.map((e) => `/** ${e[1]} */\n_${e[0]} = '${e[0]}'`).join(',\n')}\n}`;

  // output type.ts
  await writeTextFile(path.join(outputDir, 'type.ts'), typeString);
}

async function buildDistributionPackageJSON(outputDir) {
  const now = new Date();
  // output package.json (for distribution)
  await writeTextFile(
    path.join(outputDir, 'package.json'),
    JSON.stringify(
      {
        name: '@erichsia7/material-symbols-list',
        version: `${now.getFullYear()}.${(now.getMonth() + 1) * 100 + now.getDate()}.${now.getHours() * 100 + now.getMinutes()}`,
        private: false,
        description: 'Material Symbols List',
        homepage: 'https://github.com/EricHsia7/material-symbols-list',
        bugs: {
          url: 'https://github.com/EricHsia7/material-symbols-list/issues'
        },
        repository: {
          type: 'git',
          url: 'git+https://github.com/EricHsia7/material-symbols-list.git'
        },
        author: 'EricHsia7',
        type: 'module',
        types: './type.ts'
      },
      null,
      2
    )
  );
}

async function main() {
  const versions = require('./versions.json');
  const timestamps = require('./timestamps.json');
  const outputDir = './dist';
  await makeDirectory(outputDir);
  const tagFiles = await getFiles('./tags/');
  const synonymyFiles = await getFiles('./synonymies/');
  const descriptionFiles = await getFiles('./descriptions/');
  await buildIndex(tagFiles, versions, outputDir);
  await buildSearchIndex(tagFiles, synonymyFiles, versions, timestamps, outputDir);
  await buildDescription(descriptionFiles, versions, timestamps, outputDir);
  await buildTypescriptFile(descriptionFiles, versions, outputDir);
  await buildStats(versions, timestamps, outputDir);
  await buildDistributionPackageJSON(outputDir);

  process.exit(0);
}

main();
