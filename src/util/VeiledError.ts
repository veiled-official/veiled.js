export type VeiledErrorCode =
  | 'AlreadyLoggedIn'
  | 'CollectorEnded'
  | 'EventProcessingFailed'
  | 'GatewayConnectFailed'
  | 'GatewayDisconnected'
  | 'GatewayUrlInsecure'
  | 'InteractionAlreadyReplied'
  | 'InteractionNotReplied'
  | 'InvalidBitField'
  | 'InvalidColor'
  | 'LoginAborted'
  | 'MalformedResponse'
  | 'MessageNotFound'
  | 'NotLoggedIn'
  | 'OptionNotFound'
  | 'OptionTypeMismatch'
  | 'OptionUnresolved'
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
