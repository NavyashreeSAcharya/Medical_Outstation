sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast"
], function (Controller, JSONModel, Fragment, MessageToast) {
    "use strict";

    return Controller.extend("outstation.medicaloutstation.controller.Outstation", {

        onInit: function () {
            const oEmpModel = new JSONModel({
                allOutstationRecords: []
            });
            this.getView().setModel(oEmpModel, "empModel");
        },

        OnAddOutStation: function () {
            const oView = this.getView();

            if (!this._pAddDialog) {
                this._pAddDialog = Fragment.load({
                    id: oView.getId(),
                    name: "outstation.medicaloutstation.view.fragments.AddOutstationDialog", // match your fragment path
                    controller: this
                }).then(function (oDialog) {
                    oView.addDependent(oDialog);
                    return oDialog;
                });
            }

            this._pAddDialog.then(function (oDialog) {
                oDialog.open();
            });
        },

        onSaveOutstation: function () {
            const sName = this.byId("inpDependantName").getValue().trim();
            const sRelation = this.byId("selRelation").getSelectedKey();
            const sPlace = this.byId("inpPlace").getValue().trim();
            const sFromDate = this.byId("dpFromDate").getValue();
            const sToDate = this.byId("dpToDate").getValue();
            const sPurpose = this.byId("txtPurposeOfVisit").getValue().trim();

            if (!sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageToast.show("Please fill all required fields.");
                return;
            }

            const oEmpModel = this.getView().getModel("empModel");
            const aRecords = oEmpModel.getProperty("/allOutstationRecords") || [];

            aRecords.push({
                id: Date.now().toString(),
                dependantName: sName,
                relation: sRelation,
                place: sPlace,
                fromDate: sFromDate,
                toDate: sToDate,
                purposeOfVisit: sPurpose
            });

            oEmpModel.setProperty("/allOutstationRecords", aRecords);

            MessageToast.show("Out of station record saved.");
            this._clearOutstationForm();
            this.byId("addOutstationDialog").close();
        },

        onCancelOutstation: function () {
            this._clearOutstationForm();
            this.byId("addOutstationDialog").close();
        },

        _clearOutstationForm: function () {
            this.byId("inpDependantName").setValue("");
            this.byId("selRelation").setSelectedKey("");
            this.byId("inpPlace").setValue("");
            this.byId("dpFromDate").setValue("");
            this.byId("dpToDate").setValue("");
            this.byId("txtPurposeOfVisit").setValue("");
        }
    });
});