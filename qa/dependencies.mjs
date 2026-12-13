import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const local = createRequire(import.meta.url);
export const resolveDependency = name => local.resolve(name);
export const dependency = name => import(pathToFileURL(resolveDependency(name)));
