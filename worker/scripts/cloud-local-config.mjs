import {readFileSync,writeFileSync} from 'node:fs';
import {localCloudConfig} from '../src/cloud-local-config.js';
// Only writes the fixed, disposable local config. No deploy command or credentials.
const base=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8').replace(/^\s*\/\/.*$/gm,''));
writeFileSync(new URL('../wrangler.cloud-local.json',import.meta.url),JSON.stringify(localCloudConfig(base),null,2)+'\n',{flag:'wx'});
