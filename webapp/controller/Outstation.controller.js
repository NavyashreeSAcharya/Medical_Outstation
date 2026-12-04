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

        _getDialogControl: function (sControlId) {
            return Fragment.byId(this.getView().getId(), sControlId);
        },

        _setDialogValues: function (oData) {
            const oRecord = oData || {};
            this._getDialogControl("inpDependantName").setValue(oRecord.dependantName || "");
            this._getDialogControl("selRelation").setSelectedKey(oRecord.relation || "Self");
            this._getDialogControl("inpPlace").setValue(oRecord.place || "");
            this._getDialogControl("dpFromDate").setValue(oRecord.fromDate || "");
            this._getDialogControl("dpToDate").setValue(oRecord.toDate || "");
            this._getDialogControl("txtPurposeOfVisit").setValue(oRecord.purposeOfVisit || "");
        },

        _openOutstationDialog: function (oData, bIsEdit, sEditPath) {
            const oView = this.getView();
            this._bIsEditMode = !!bIsEdit;
            this._sEditPath = bIsEdit ? sEditPath : null;

            if (!this._pOutstationDialog) {
                this._pOutstationDialog = Fragment.load({
                    id: oView.getId(),
                    name: "outstation.medicaloutstation.view.fragments.AddOutstationDialog",
                    controller: this
                }).then(function (oDialog) {
                    oView.addDependent(oDialog);
                    return oDialog;
                });
            }

            const that = this;
            this._pOutstationDialog.then(function (oDialog) {
                oDialog.setTitle(bIsEdit ? "Edit Out of Station Record" : "Add Out of Station Record");
                that._setDialogValues(oData);
                oDialog.open();
            });
        },

        OnAddOutStation: function () {
            this._openOutstationDialog(null, false, null);
        },

        onHrRowPress: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext("empModel");
            if (!oContext) {
                return;
            }
            this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath());
        },

        onSaveOutstation: function () {
            const sName = this._getDialogControl("inpDependantName").getValue().trim();
            const sRelation = this._getDialogControl("selRelation").getSelectedKey();
            const sPlace = this._getDialogControl("inpPlace").getValue().trim();
            const sFromDate = this._getDialogControl("dpFromDate").getValue();
            const sToDate = this._getDialogControl("dpToDate").getValue();
            const sPurpose = this._getDialogControl("txtPurposeOfVisit").getValue().trim();

            if (!sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageToast.show("Please fill all required fields.");
                return;
            }

            const oEmpModel = this.getView().getModel("empModel");

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oEmpModel.getProperty(this._sEditPath) || {};
                oEmpModel.setProperty(this._sEditPath, Object.assign({}, oExisting, {
                    dependantName: sName,
                    relation: sRelation,
                    place: sPlace,
                    fromDate: sFromDate,
                    toDate: sToDate,
                    purposeOfVisit: sPurpose
                }));
                MessageToast.show("Out of station record updated.");
            } else {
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
            }

            this._clearOutstationForm();
            this._getDialogControl("addOutstationDialog").close();
        },

        onCancelOutstation: function () {
            this._clearOutstationForm();
            this._getDialogControl("addOutstationDialog").close();
        },

        _clearOutstationForm: function () {
            this._getDialogControl("inpDependantName").setValue("");
            this._getDialogControl("selRelation").setSelectedKey("Self");
            this._getDialogControl("inpPlace").setValue("");
            this._getDialogControl("dpFromDate").setValue("");
            this._getDialogControl("dpToDate").setValue("");
            this._getDialogControl("txtPurposeOfVisit").setValue("");
        }
    });
});