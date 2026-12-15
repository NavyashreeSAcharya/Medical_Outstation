/**
 * eslint-disable @sap/ui5-jsdocs/no-jsdoc
 */

sap.ui.define([
    "sap/ui/core/UIComponent",
    "sap/ui/Device",
    "sap/ui/model/json/JSONModel",
    "outstation/medicaloutstation/model/models"
], function (UIComponent, Device, JSONModel, models) {
    "use strict";

    return UIComponent.extend("outstation.medicaloutstation.Component", {
        metadata: {
            manifest: "json"
        },

        /**
         * The component is initialized by UI5 automatically during the startup of the app and calls the init method once.
         * @public
         * @override
         */
        init: function () {
            // call the base component's init function
            UIComponent.prototype.init.apply(this, arguments);

            // enable routing
            this.getRouter().initialize();

            // set the device model
            this.setModel(models.createDeviceModel(), "device");

            // set the user/role model
            const oUserModel = new JSONModel({
                name: "",
                OutstationUser: false,
                OutstationHR: false
            });
            this.setModel(oUserModel, "user");

            // load user roles, then initialize routing
            this._loadUserRoles(oUserModel);
        },

        _loadUserRoles: async function (oUserModel) {
            try {
                const sAppId = this.getManifestEntry("/sap.app/id").replace(/\./g, "/");
                const sUrl = sap.ui.require.toUrl(sAppId + "/user-api/currentUser");
                const oResponse = await fetch(sUrl, { credentials: "include" });

                if (!oResponse.ok) {
                    throw new Error("HTTP " + oResponse.status);
                }

                const oData = await oResponse.json();
                const aScopes = Array.isArray(oData.scopes) ? oData.scopes : [];

                oUserModel.setData({
                    name: oData.displayName || oData.name || "",
                    OutstationUser: aScopes.some((sScope) => sScope.endsWith(".OutstationUser")),
                    OutstationHR: aScopes.some((sScope) => sScope.endsWith(".OutstationHR"))
                });
            } catch (oError) {
                console.warn("Could not read XSUAA scopes:", oError && oError.message ? oError.message : oError);
                oUserModel.setData({
                    name: "",
                    OutstationUser: false,
                    OutstationHR: false
                });
            }
        }
    });
});