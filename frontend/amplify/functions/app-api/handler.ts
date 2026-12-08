import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyResultV2,
} from 'aws-lambda';

const items = [
  {
    id: 'item-001',
    name: 'Coastal light',
    category: 'Landscape',
    description: 'A sample record returned by the authenticated Lambda API.',
  },
  {
    id: 'item-002',
    name: 'Morning still life',
    category: 'Still life',
    description: 'Replace these demo records with data from your application.',
  },
  {
    id: 'item-003',
    name: 'City after rain',
    category: 'Street',
    description: 'Both API routes require a valid Cognito user-pool token.',
  },
];

export async function handler(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> {
  const method = event.requestContext.http.method;
  const path = event.rawPath.replace(/\/+$/, '') || '/';

  if (method !== 'GET') {
    return {
      statusCode: 405,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'Method not allowed' }),
    };
  }

  if (path === '/items') {
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(items),
    };
  }

  if (path === '/profile') {
    const claims = event.requestContext.authorizer.jwt.claims;
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        userId: claims.sub ?? null,
        email: claims.email ?? null,
      }),
    };
  }

  return {
    statusCode: 404,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Not found' }),
  };
}
