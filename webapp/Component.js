/**
 * eslint-disable @sap/ui5-jsdocs/no-jsdoc
 */

sap.ui.define([
    "sap/ui/core/UIComponent",
    "sap/ui/Device",
    "sap/ui/model/json/JSONModel",
    "outstation/medicaloutstation/model/models"
],
    function (UIComponent, Device, JSONModel, models) {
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
            }
        });
    }
);