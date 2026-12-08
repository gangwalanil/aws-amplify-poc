import { defineFunction } from '@aws-amplify/backend';

export const appApi = defineFunction({
  name: 'imagewell-api',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
});
