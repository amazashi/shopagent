declare module 'esdk-obs-nodejs' {
  type ObsResult = {
    CommonMsg: { Status: number; Code?: string; Message?: string };
    InterfaceResult?: Record<string, unknown>;
  };

  class ObsClient {
    constructor(config: {
      access_key_id: string;
      secret_access_key: string;
      security_token?: string;
      server: string;
      timeout?: number;
    });
    putObject(input: {
      Bucket: string;
      Key: string;
      Body: Buffer;
      ContentType?: string;
    }): Promise<ObsResult>;
    close(): void;
  }

  export = ObsClient;
}
