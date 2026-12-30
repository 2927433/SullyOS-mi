declare const worker: {
    fetch(request: Request, env: {
        ALLOWED_ORIGIN: string;
        PRESS_ACCESS_KEY: string;
        X_BEARER_TOKEN: string;
    }): Promise<Response>;
};

export default worker;
