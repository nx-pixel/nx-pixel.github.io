// battle_bridge.js
// Подключается через <script src="battle_bridge.js"></script>

var BattleBridge = {
    _resolve: null,

    /**
     * Запускает симуляцию боя
     * @param {string} planetKey - ключ планеты из GameConfig
     * @param {number} attackerShips - кол-во кораблей атакующего
     * @param {string} attackerFaction - фракция атакующего
     * @param {number} defenderShips - кол-во кораблей защитника
     * @returns {Promise<Object>} Результат боя
     */
    launchBattle: function(planetKey, attackerShips, attackerFaction, defenderShips) {
        var self = this;
        return new Promise(function(resolve) {
            self._resolve = resolve;

            var request = {
                type: 'BATTLE_REQUEST',
                planetKey: planetKey,
                attacker: { ships: attackerShips, faction: attackerFaction },
                defender: { ships: defenderShips },
                timestamp: Date.now()
            };

            localStorage.setItem('vqg_battle_request', JSON.stringify(request));

            // Открываем симуляцию в новой вкладке
            window.open('vedic_queen_galaxy.html?mode=battle', '_blank');
        });
    },

    _onResult: function(result) {
        if (this._resolve) {
            this._resolve(result);
            this._resolve = null;
        }
        localStorage.removeItem('vqg_battle_result');
    },

    init: function() {
        var self = this;

        // Канал 1: postMessage (мгновенный)
        window.addEventListener('message', function(e) {
            if (e.data && e.data.type === 'BATTLE_RESULT') {
                self._onResult(e.data);
            }
        });

        // Канал 2: localStorage (резервный, при возврате на вкладку)
        window.addEventListener('focus', function() {
            var raw = localStorage.getItem('vqg_battle_result');
            if (raw) {
                try {
                    self._onResult(JSON.parse(raw));
                } catch(e) {
                    localStorage.removeItem('vqg_battle_result');
                }
            }
        });
    }
};

BattleBridge.init();
