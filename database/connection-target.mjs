/** Reject observable database target differences; matching values are not proof of identity. */
export function requireMatchingTarget(expected,actual){
 if(!expected||!actual||!expected.database||expected.database!==actual.database||
   (expected.address&&actual.address&&(expected.address!==actual.address||expected.port!==actual.port))){
  throw Error('Database connection targets differ');
 }
}

/** Read the published migration history through the supplied connection. */
export async function migrationHistory(client){
 return (await client.query('SELECT name,checksum FROM app_meta.migrations ORDER BY name')).rows;
}

export function requireMatchingHistory(expected,actual){
 if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Database migration histories differ');
}
