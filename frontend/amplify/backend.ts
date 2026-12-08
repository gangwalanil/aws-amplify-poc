import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as logs from 'aws-cdk-lib/aws-logs';
import { appApi } from './functions/app-api/resource';
import { storage } from './storage/resource';

const backend = defineBackend({ auth, storage, appApi });
const { cfnIdentityPool } = backend.auth.resources.cfnResources;
cfnIdentityPool.allowUnauthenticatedIdentities = false;

const apiStack = backend.createStack('AppApiStack');
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173';

const logKey = new kms.Key(apiStack, 'ApiLogKey', { enableKeyRotation: true });
logKey.addToResourcePolicy(
  new iam.PolicyStatement({
    principals: [new iam.ServicePrincipal(`logs.${apiStack.region}.amazonaws.com`)],
    actions: [
      'kms:Encrypt*',
      'kms:Decrypt*',
      'kms:ReEncrypt*',
      'kms:GenerateDataKey*',
      'kms:Describe*',
    ],
    resources: ['*'],
    conditions: {
      ArnLike: {
        'kms:EncryptionContext:aws:logs:arn': `arn:aws:logs:${apiStack.region}:${apiStack.account}:log-group:*`,
      },
    },
  }),
);

const accessLogs = new logs.LogGroup(apiStack, 'HttpApiAccessLogs', {
  encryptionKey: logKey,
  retention: logs.RetentionDays.THREE_MONTHS,
});

const httpApi = new apigwv2.HttpApi(apiStack, 'ImagewellApi', {
  apiName: 'imagewell-api',
  corsPreflight: {
    allowOrigins: [frontendOrigin],
    allowMethods: [apigwv2.CorsHttpMethod.GET],
    allowHeaders: ['authorization', 'content-type'],
  },
  defaultAuthorizer: new HttpUserPoolAuthorizer(
    'CognitoAuthorizer',
    backend.auth.resources.userPool,
    { userPoolClients: [backend.auth.resources.userPoolClient] },
  ),
});

const apiIntegration = new HttpLambdaIntegration(
  'ImagewellApiIntegration',
  backend.appApi.resources.lambda,
);

httpApi.addRoutes({
  path: '/items',
  methods: [apigwv2.HttpMethod.GET],
  integration: apiIntegration,
});

httpApi.addRoutes({
  path: '/profile',
  methods: [apigwv2.HttpMethod.GET],
  integration: apiIntegration,
});

const defaultStage = httpApi.defaultStage?.node.defaultChild;
if (!defaultStage) {
  throw new Error('The API Gateway default stage was not created.');
}

const httpStage = defaultStage as apigwv2.CfnStage;
httpStage.defaultRouteSettings = {
  throttlingRateLimit: 100,
  throttlingBurstLimit: 200,
};
httpStage.accessLogSettings = {
  destinationArn: accessLogs.logGroupArn,
  format: JSON.stringify({
    requestId: '$context.requestId',
    routeKey: '$context.routeKey',
    status: '$context.status',
    sourceIp: '$context.identity.sourceIp',
  }),
};

const apiUrl = httpApi.url;
if (!apiUrl) {
  throw new Error('The API Gateway URL was not created.');
}

backend.addOutput({ custom: { apiUrl } });
