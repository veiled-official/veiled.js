export type VeiledErrorCode =
  | 'AlreadyLoggedIn'
  | 'EventProcessingFailed'
  | 'GatewayConnectFailed'
  | 'GatewayDisconnected'
  | 'GatewayUrlInsecure'
  | 'InvalidBitField'
  | 'InvalidColor'
  | 'LoginAborted'
  | 'MalformedResponse'
  | 'MessageNotFound'
  | 'NotLoggedIn'
  | 'ReplayAckFailed'
  | 'ReplayNotFound'
  | 'TokenInvalid'
  | 'TooManyFiles'
  | 'UnsupportedOption';

export class VeiledError extends Error {
  readonly code: VeiledErrorCode;

  constructor(code: VeiledErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VeiledError';
    this.code = code;
  }
}
