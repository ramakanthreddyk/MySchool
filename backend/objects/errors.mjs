export class EvidenceError extends Error {
 constructor(code){super(code);this.name='EvidenceError';this.code=code;}
}
export function evidenceFailure(code){throw new EvidenceError(code);}
export const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
export const sha256=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function boundedBytes(bytes,maxBytes){
 if(!Buffer.isBuffer(bytes)||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024||bytes.length>maxBytes)evidenceFailure('EVIDENCE_SIZE_INVALID');
}
