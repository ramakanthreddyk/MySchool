/** Temporary password-only QA window, limited to the dedicated staging deployment.
 * Never modify a session's actual assurance or its stored factor enrollment. */
export function passwordOnly(settings,env=process.env,now=Date.now()){
 return settings.localEnabled===true && settings.webOrigin==='https://myschool-staging.vercel.app'
  && env.RAILWAY_PROJECT_NAME==='MySchool-staging' && env.RAILWAY_SERVICE_NAME==='myschool-api'
  && env.RAILWAY_ENVIRONMENT_NAME==='production'
  && now>=Date.parse('2026-12-22T12:20:00Z') && now<Date.parse('2026-12-29T12:20:00Z');
}
