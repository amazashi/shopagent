export type UserJwtPayload = {
  sub: string;
  email: string;
  typ: 'user';
};

export type UserPrincipal = {
  id: bigint;
  publicId: string;
  email: string;
  nickname: string | null;
  avatarUrl: string | null;
  shareProgramEnabled: boolean;
};
