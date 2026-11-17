// Shared operational capabilities (for example job status/retry) are
// cross-cutting infrastructure and must remain available in every profile;
// they are not an extra business feature bundle.
const coreModules=['F01','F02','F03','F04','F05','shared'];

export const platformAccessProfiles=Object.freeze([
 Object.freeze({
  key:'core',
    label:'Core',
  description:'School setup, staff access, student and family records, and academic setup.',
  modules:Object.freeze(coreModules)
 }),
 Object.freeze({
  key:'learning',
    label:'Learning',
  description:'Core, plus attendance and published academic results.',
  modules:Object.freeze([...coreModules,'F06','F09','portal'])
 }),
 Object.freeze({
  key:'complete',
    label:'Complete',
  description:'Learning, plus school fees, payment records and school notices to parents.',
  modules:Object.freeze([...coreModules,'F06','F07','F08','F09','F11','portal'])
 })
]);

/** Return an access profile's module allowlist, or null for an unknown profile. */
export function modulesForAccessProfile(profileKey){
 return platformAccessProfiles.find(profile=>profile.key===profileKey)?.modules??null;
}
