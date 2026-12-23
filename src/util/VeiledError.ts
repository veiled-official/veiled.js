export type VeiledErrorCode =
  | 'AlreadyLoggedIn'
  | 'GatewayConnectFailed'
  | 'GatewayDisconnected'
  | 'GatewayUrlInsecure'
  | 'InvalidBitField'
  | 'LoginAborted'
  | 'MalformedResponse'
  | 'NotLoggedIn'
  | 'ReplayAckFailed'
  | 'ReplayNotFound'
  | 'TokenInvalid';

export class VeiledError extends Error {
  readonly code: VeiledErrorCode;

  constructor(code: VeiledErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VeiledError';
    this.code = code;
  }
}
