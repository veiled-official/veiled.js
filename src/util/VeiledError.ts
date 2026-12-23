export type VeiledErrorCode =
  | 'AlreadyLoggedIn'
  | 'BanNotFound'
  | 'CollectorEnded'
  | 'EmojiNotFound'
  | 'EventProcessingFailed'
  | 'GatewayConnectFailed'
  | 'GatewayDisconnected'
  | 'GatewayUrlInsecure'
  | 'InteractionAlreadyReplied'
  | 'InteractionNotReplied'
  | 'InvalidBitField'
  | 'InvalidColor'
  | 'InviteNotFound'
  | 'LoginAborted'
  | 'MalformedResponse'
  | 'MemberNotCached'
  | 'MemberNotFound'
  | 'MessageNotFound'
  | 'NotLoggedIn'
  | 'OptionNotFound'
  | 'OptionTypeMismatch'
  | 'OptionUnresolved'
  | 'OverwriteNotFound'
  | 'ReplayAckFailed'
  | 'ReplayNotFound'
  | 'RoomNotCached'
  | 'ThreadMemberNotFound'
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
