export type AdminJwtPayload = {
  sub: string;
  email: string;
  role: string;
  typ: 'admin';
};

export type AdminPrincipal = {
  id: bigint;
  email: string;
  role: string;
  displayName: string | null;
};
