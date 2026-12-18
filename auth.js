// ============================================================
// ポータルサイト 簡易認証モジュール
// ユーザーの追加・変更は UserAdmin\run_admin.vbs からも行えます。
// ============================================================

const Auth = {
    SESSION_KEY: 'portal_auth_session',
    SESSION_DURATION_MS: 24 * 60 * 60 * 1000, // 24時間

    // In-memory "DB" to avoid file:/// CORS issues
    USERS: [
        {
            "id": "test",
            "passwordHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
        },
        {
            "id": "test2",
            "passwordHash": "60303ae22b998861bce3b28f33eec1be758a213c86c93c076dbe9f558c11c752"
        }
    ],

    // Pure-JS SHA-256 fallback (file:/// など crypto.subtle が使えない環境向け)
    _sha256Fallback(ascii) {
        const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
        const mathPow = Math.pow;
        const maxWord = mathPow(2, 32);
        let result = '';
        const words = [];
        const bytes = new TextEncoder().encode(ascii);
        const asciiBitLength = bytes.length * 8;

        const hash = [];
        const k = [];
        let primeCounter = 0;
        const isComposite = {};

        for (let candidate = 2; primeCounter < 64; candidate++) {
            if (!isComposite[candidate]) {
                for (let i = 0; i < 313; i += candidate) {
                    isComposite[i] = candidate;
                }
                hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
                k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
            }
        }

        const padded = new Uint8Array(bytes.length + 1);
        padded.set(bytes);
        padded[bytes.length] = 0x80;

        let totalLen = padded.length;
        while (totalLen % 64 !== 56) totalLen++;
        const full = new Uint8Array(totalLen + 8);
        full.set(padded);

        const highBits = Math.floor(asciiBitLength / maxWord);
        const lowBits = asciiBitLength >>> 0;
        const view = new DataView(full.buffer);
        view.setUint32(totalLen, highBits, false);
        view.setUint32(totalLen + 4, lowBits, false);

        for (let i = 0; i < full.length; i += 4) {
            words.push(view.getUint32(i, false));
        }

        for (let j = 0; j < words.length;) {
            const w = words.slice(j, (j += 16));
            const oldHash = hash.slice(0);

            for (let i = 0; i < 64; i++) {
                const w15 = w[i - 15], w2 = w[i - 2];
                const a = hash[0], e = hash[4];
                const temp1 = hash[7]
                    + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
                    + ((e & hash[5]) ^ ((~e) & hash[6]))
                    + k[i]
                    + (w[i] = (i < 16) ? w[i] : (
                        w[i - 16]
                        + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
                        + w[i - 7]
                        + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
                    ) | 0);
                const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
                    + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

                hash.unshift((temp1 + temp2) | 0);
                hash[4] = (hash[4] + temp1) | 0;
                hash.pop();
            }

            for (let i = 0; i < 8; i++) {
                hash[i] = (hash[i] + oldHash[i]) | 0;
            }
        }

        for (let i = 0; i < 8; i++) {
            for (let j = 3; j + 1; j--) {
                const b = (hash[i] >> (j * 8)) & 255;
                result += ((b < 16) ? '0' : '') + b.toString(16);
            }
        }
        return result;
    },

    async hashPassword(password) {
        if (window.crypto && window.crypto.subtle) {
            try {
                const msgUint8 = new TextEncoder().encode(password);
                const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
            } catch (e) {
                // Fall back to pure-JS implementation
            }
        }
        return this._sha256Fallback(password);
    },

    async login(username, password) {
        try {
            const trimmedId = (username || '').trim();
            const inputHash = await this.hashPassword(password);
            const user = this.USERS.find(u => u.id === trimmedId && u.passwordHash === inputHash);

            if (user) {
                sessionStorage.setItem(this.SESSION_KEY, JSON.stringify({
                    id: user.id,
                    timestamp: Date.now()
                }));
                return true;
            }
            return false;
        } catch (error) {
            console.error('Auth error:', error);
            return false;
        }
    },

    logout() {
        sessionStorage.removeItem(this.SESSION_KEY);
    },

    getSession() {
        try {
            const raw = sessionStorage.getItem(this.SESSION_KEY);
            if (!raw) return null;

            const data = JSON.parse(raw);
            if (!data || !data.id || !data.timestamp) {
                this.logout();
                return null;
            }
            if (Date.now() - data.timestamp > this.SESSION_DURATION_MS) {
                this.logout();
                return null;
            }
            return data;
        } catch (e) {
            this.logout();
            return null;
        }
    },

    isLoggedIn() {
        return this.getSession() !== null;
    }
};
