#!/usr/bin/env node
import { main } from './cli.js';
import { toUserMessage } from './errors.js';

main(process.argv.slice(2))
  .then((code) => {
    if (code !== 0) {
      process.exitCode = code;
    }
  })
  .catch((error) => {
    console.error(toUserMessage(error));
    process.exitCode = 1;
  });
