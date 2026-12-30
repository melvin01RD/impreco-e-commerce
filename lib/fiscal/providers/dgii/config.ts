export class DgiiTransportError extends Error {
  constructor(
    public readonly code:
      | "INVALID_CONFIGURATION" | "NETWORK_DISABLED"
      | "INVALID_SIGNED_XML" | "AUTHENTICATION_FAILED" | "BAD_DGII_RESPONSE"
      | "RESULT_UNAVAILABLE",
    public readonly httpStatus?: number,
  ) {
    super(code);
    this.name = "DgiiTransportError";
  }
}

/** Fixed endpoints for authentication only; RFCE lookup has its own fixed URL. */
export const dgiiTestecfAuthEndpoints = Object.freeze({
  seed: "https://ecf.dgii.gov.do/testecf/autenticacion/api/autenticacion/semilla",
  validateSeed: "https://ecf.dgii.gov.do/testecf/autenticacion/api/autenticacion/validarsemilla",
});

/** Network requires two opt-ins. Does not alter the free-invoicer/Medasoft modes. */
export function dgiiDirectNetworkEnabled() {
  return process.env.NODE_ENV !== "production" &&
    process.env.FISCAL_PROVIDER_MODE === "dgii-free" &&
    process.env.FISCAL_DGII_PILOT === "true" &&
    process.env.FISCAL_DGII_NETWORK === "true";
}

export function dgiiTestecfConfigured() {
  return dgiiDirectNetworkEnabled() &&
    /^\d{9}$/.test(process.env.FISCAL_DGII_RNC ?? "") &&
    !!process.env.FISCAL_DGII_P12_PATH && !!process.env.FISCAL_DGII_P12_PASSWORD;
}
