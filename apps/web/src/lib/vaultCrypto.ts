import {
  CfDeskSchema,
  DebtGuaranteeRecordSchema,
  FinancialAnnualSchema,
  FiscalFlowSchema,
  GovernanceComplianceSchema,
  InternalCircularSchema,
  SensitivityLevelSchema,
  SoeMasterSchema,
  type CustomComplianceRule,
  type PrivateVaultOverlay,
} from '@cf-workbench/domain-rules';

export const VAULT_FORMAT = 'cf-workbench-vault' as const;
export const VAULT_VERSION = 1 as const;
export const VAULT_KDF = 'PBKDF2-SHA256' as const;
export const VAULT_ITERATIONS = 150_000;
export const MIN_PASSPHRASE_LENGTH = 8;

const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;

export interface EncryptedVaultEnvelope {
  readonly format: typeof VAULT_FORMAT;
  readonly version: typeof VAULT_VERSION;
  readonly kdf: typeof VAULT_KDF;
  readonly iterations: number;
  readonly salt_b64: string;
  readonly iv_b64: string;
  readonly ciphertext_b64: string;
}

const VALID_RULE_SEVERITIES = new Set(['pass', 'warning', 'fail']);

function requireSubtleCrypto(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is unavailable in this environment.');
  }
  return cryptoObj.subtle;
}

function assertValidPassphrase(passphrase: string): void {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Vault passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    const copy = new Uint8Array(new ArrayBuffer(buf.byteLength));
    copy.set(buf);
    return copy;
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = requireSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

function validateEnvelope(raw: unknown): EncryptedVaultEnvelope {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid vault file: expected JSON object envelope.');
  }
  const rec = raw as Record<string, unknown>;
  if (rec['format'] !== VAULT_FORMAT) {
    throw new Error('Invalid vault file: unrecognized format identifier.');
  }
  if (rec['version'] !== VAULT_VERSION) {
    throw new Error(`Unsupported vault file version: ${String(rec['version'])}.`);
  }
  if (rec['kdf'] !== VAULT_KDF) {
    throw new Error(`Unsupported vault KDF: ${String(rec['kdf'])}.`);
  }
  if (
    typeof rec['iterations'] !== 'number' ||
    !Number.isInteger(rec['iterations']) ||
    rec['iterations'] < 10_000
  ) {
    throw new Error('Invalid vault file: invalid PBKDF2 iteration count.');
  }
  if (
    typeof rec['salt_b64'] !== 'string' ||
    typeof rec['iv_b64'] !== 'string' ||
    typeof rec['ciphertext_b64'] !== 'string'
  ) {
    throw new Error('Invalid vault file: missing salt, IV, or ciphertext.');
  }

  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: VAULT_KDF,
    iterations: rec['iterations'],
    salt_b64: rec['salt_b64'],
    iv_b64: rec['iv_b64'],
    ciphertext_b64: rec['ciphertext_b64'],
  };
}

function validateCustomRule(raw: unknown, idx: number): CustomComplianceRule {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Invalid custom_rules[${idx}]: expected object.`);
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec['rule_id'] !== 'string' || rec['rule_id'].length === 0) {
    throw new Error(`Invalid custom_rules[${idx}]: missing rule_id.`);
  }
  if (typeof rec['title'] !== 'string' || rec['title'].length === 0) {
    throw new Error(`Invalid custom_rules[${idx}]: missing title.`);
  }
  if (typeof rec['description'] !== 'string') {
    throw new Error(`Invalid custom_rules[${idx}]: missing description.`);
  }
  if (typeof rec['severity'] !== 'string' || !VALID_RULE_SEVERITIES.has(rec['severity'])) {
    throw new Error(`Invalid custom_rules[${idx}]: severity must be pass, warning, or fail.`);
  }
  const desksParsed = CfDeskSchema.array().safeParse(rec['applicable_desks']);
  if (!desksParsed.success) {
    throw new Error(`Invalid custom_rules[${idx}]: invalid applicable_desks.`);
  }
  const sensParsed = SensitivityLevelSchema.safeParse(rec['sensitivity']);
  if (!sensParsed.success) {
    throw new Error(`Invalid custom_rules[${idx}]: invalid sensitivity.`);
  }
  const soes = Array.isArray(rec['applicable_soes'])
    ? rec['applicable_soes'].filter((s): s is string => typeof s === 'string')
    : [];

  return {
    rule_id: rec['rule_id'],
    title: rec['title'],
    description: rec['description'],
    severity: rec['severity'] as CustomComplianceRule['severity'],
    applicable_desks: desksParsed.data,
    applicable_soes: soes,
    ...(Array.isArray(rec['action_types'])
      ? { action_types: rec['action_types'].filter((s): s is string => typeof s === 'string') }
      : {}),
    ...(Array.isArray(rec['keywords'])
      ? { keywords: rec['keywords'].filter((s): s is string => typeof s === 'string') }
      : {}),
    ...(typeof rec['om_reference'] === 'string' ? { om_reference: rec['om_reference'] } : {}),
    sensitivity: sensParsed.data,
  };
}

function validateDecryptedOverlay(raw: unknown): PrivateVaultOverlay {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Decrypted vault payload is not a valid JSON object.');
  }
  const rec = raw as Record<string, unknown>;

  const parseArray = <T>(
    key: string,
    schema: {
      safeParse(v: unknown): { success: boolean; data?: readonly T[]; error?: { message: string } };
    },
  ): readonly T[] | undefined => {
    const val = rec[key];
    if (val === undefined) return undefined;
    const res = schema.safeParse(val);
    if (!res.success || !res.data) {
      throw new Error(`Vault payload validation failed for "${key}": ${res.error?.message ?? 'invalid data'}`);
    }
    return res.data;
  };

  let customRules: readonly CustomComplianceRule[] | undefined;
  if (rec['custom_rules'] !== undefined) {
    if (!Array.isArray(rec['custom_rules'])) {
      throw new Error('Vault payload validation failed for "custom_rules": expected array.');
    }
    customRules = rec['custom_rules'].map((item, idx) => validateCustomRule(item, idx));
  }

  return {
    ...(rec['soes_master'] !== undefined
      ? { soes_master: parseArray('soes_master', SoeMasterSchema.array()) }
      : {}),
    ...(rec['financials_annual'] !== undefined
      ? { financials_annual: parseArray('financials_annual', FinancialAnnualSchema.array()) }
      : {}),
    ...(rec['fiscal_flows'] !== undefined
      ? { fiscal_flows: parseArray('fiscal_flows', FiscalFlowSchema.array()) }
      : {}),
    ...(rec['debt_and_guarantees'] !== undefined
      ? {
          debt_and_guarantees: parseArray(
            'debt_and_guarantees',
            DebtGuaranteeRecordSchema.array(),
          ),
        }
      : {}),
    ...(rec['governance_compliance'] !== undefined
      ? {
          governance_compliance: parseArray(
            'governance_compliance',
            GovernanceComplianceSchema.array(),
          ),
        }
      : {}),
    ...(rec['internal_circulars'] !== undefined
      ? {
          internal_circulars: parseArray(
            'internal_circulars',
            InternalCircularSchema.array(),
          ),
        }
      : {}),
    ...(customRules !== undefined ? { custom_rules: customRules } : {}),
  };
}

/**
 * Encrypts a private vault overlay into a portable `.cfvault.enc` JSON envelope
 * using PBKDF2-SHA256 (150,000 iterations) + AES-GCM 256-bit via Web Crypto API.
 */
export async function encryptVaultOverlay(
  overlay: PrivateVaultOverlay,
  passphrase: string,
): Promise<string> {
  assertValidPassphrase(passphrase);
  const subtle = requireSubtleCrypto();

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTE_LENGTH));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTE_LENGTH));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, VAULT_ITERATIONS, ['encrypt']);
  const plaintext = new TextEncoder().encode(JSON.stringify(overlay));
  const ciphertextBuffer = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);

  const envelope: EncryptedVaultEnvelope = {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: VAULT_KDF,
    iterations: VAULT_ITERATIONS,
    salt_b64: bytesToBase64(salt),
    iv_b64: bytesToBase64(iv),
    ciphertext_b64: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Decrypts and schema-validates a `.cfvault.enc` JSON envelope using Web Crypto API.
 * Throws a clear error if the passphrase is incorrect or the file is corrupted.
 */
export async function decryptVaultOverlay(
  encryptedJson: string,
  passphrase: string,
): Promise<PrivateVaultOverlay> {
  assertValidPassphrase(passphrase);
  const subtle = requireSubtleCrypto();

  let parsedEnvelope: unknown;
  try {
    parsedEnvelope = JSON.parse(encryptedJson);
  } catch {
    throw new Error('Incorrect passphrase or corrupted vault file.');
  }

  const envelope = validateEnvelope(parsedEnvelope);
  const salt = base64ToBytes(envelope.salt_b64);
  const iv = base64ToBytes(envelope.iv_b64);
  const ciphertext = base64ToBytes(envelope.ciphertext_b64);

  const key = await deriveAesKey(passphrase, salt, envelope.iterations, ['decrypt']);

  let plaintextBuffer: ArrayBuffer;
  try {
    plaintextBuffer = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  } catch {
    throw new Error('Incorrect passphrase or corrupted vault file.');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(plaintextBuffer));
  } catch {
    throw new Error('Incorrect passphrase or corrupted vault file.');
  }

  return validateDecryptedOverlay(payload);
}
