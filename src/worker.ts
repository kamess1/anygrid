import { generate, type Options } from './generate.ts';
onmessage = (e: MessageEvent<Options>) => postMessage(generate(e.data));
