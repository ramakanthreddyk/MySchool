import parser from '@apidevtools/swagger-parser';
await parser.validate('planning/contracts/openapi.json');
console.log('Independent OpenAPI parser validation passed.');
