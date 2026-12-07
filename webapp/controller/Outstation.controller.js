sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
], function (Controller, JSONModel, Fragment, MessageToast, MessageBox, Filter, FilterOperator) {
    "use strict";

    const DEFAULT_EMAIL = "SHIVASHANKAR@MRPL.CO.IN";

    return Controller.extend("outstation.medicaloutstation.controller.Outstation", {

        onInit: function () {
            this.getView().setModel(new JSONModel({
                dependants: [],
                outstationRecord: {
                    DEPNAME: "",
                    RELATIONTYPE: ""
                }
            }), "outstation");

            this.getView().setModel(new JSONModel({
                currentEmail: "",
                allOutstationRecords: []
            }), "empModel");

            this._loadDependantNameAndRelation();
            this._applyUserFilterToTable();

        },

        _applyUserFilterToTable: function () {
            const oTable = this._byId("idoutstationClaimsTable");
            const oBinding = oTable && oTable.getBinding("items");
            const oEmpModel = this.getView().getModel("empModel");
            const sCurrentEmail = (oEmpModel && oEmpModel.getProperty("/currentEmail")) || "";

            if (!oBinding) {
                return;
            }

            if (!sCurrentEmail) {
                oBinding.filter(new Filter("email", FilterOperator.EQ, "__NO_USER__"));
                return;
            }

            oBinding.filter(new Filter("email", FilterOperator.EQ, sCurrentEmail));
        },

        _byId: function (sId) {
            return Fragment.byId(this.getView().getId(), sId) || this.byId(sId);
        },

        _readSet: function (oModel, sPath, sEmail) {
            const mParams = {
                filters: [new Filter("USRID_LONG", FilterOperator.EQ, sEmail)],
                urlParameters: { USRID_LONG: sEmail }
            };

            return new Promise(function (resolve, reject) {
                oModel.read(sPath, Object.assign({}, mParams, {
                    success: function (oData) {
                        resolve((oData && oData.results) || []);
                    },
                    error: function () {
                        // Fallback without urlParameters if backend expects only $filter
                        oModel.read(sPath, {
                            filters: mParams.filters,
                            success: function (oData) {
                                resolve((oData && oData.results) || []);
                            },
                            error: reject
                        });
                    }
                }));
            });
        },

        _getLoggedInUser: function () {
            return new Promise(function (resolve) {
                sap.ui.require(["sap/ushell/library"], function (sapUshellLib) {
                    const oContainer = sapUshellLib && sapUshellLib.Container;
                    if (!oContainer || !oContainer.getServiceAsync) {
                        resolve({ email: "", id: "" });
                        return;
                    }
                    oContainer.getServiceAsync("UserInfo").then(function (oUserInfo) {
                        resolve({
                            email: oUserInfo.getEmail ? oUserInfo.getEmail() : "",
                            id: oUserInfo.getId ? oUserInfo.getId() : ""
                        });
                    }).catch(function () {
                        resolve({ email: "", id: "" });
                    });
                });
            });
        },

        _normalizeRelation: function (sRelation) {
            const sKey = (sRelation || "").trim().toLowerCase();
            const mMap = {
                self: "Self",
                spouse: "Spouse",
                husband: "Spouse",
                wife: "Spouse",
                son: "Son",
                daughter: "Daughter",
                father: "Father",
                mother: "Mother"
            };
            return mMap[sKey] || (sRelation || "").trim();
        },

        _loadDependantNameAndRelation: async function () {
            const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
            const oLocalModel = this.getView().getModel("outstation");
            if (!oODataModel || !oLocalModel) {
                return;
            }

            const oUser = await this._getLoggedInUser();
            const sEmail = ((oUser.email || "").trim() || DEFAULT_EMAIL).toUpperCase();
            const sUserId = (oUser.id || "").trim().toLowerCase();

            const oEmpModel = this.getView().getModel("empModel");
            if (oEmpModel) {
                oEmpModel.setProperty("/currentEmail", sEmail.toLowerCase());
                this._applyUserFilterToTable();
            }

            let sPernr = "";
            try {
                const aEmployees = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet", sEmail);
                const oEmp = aEmployees[0];
                if (oEmp && oEmp.PERNR) {
                    sPernr = String(oEmp.PERNR).trim().replace(/^0+/, "");
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_EMPDETAILSSet:", oErr);
            }

            try {
                const aMedRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", sEmail);
                const aDependants = aMedRows.filter(function (oRow) {
                    const sRowPernr = String(oRow.Pernr || "").trim().replace(/^0+/, "");
                    const sRowUsr = String(oRow.USRID_LONG || "").trim().toLowerCase();
                    return (sPernr && sRowPernr === sPernr) ||
                        sRowUsr === sEmail.toLowerCase() ||
                        (sUserId && sRowUsr === sUserId);
                });

                oLocalModel.setProperty("/dependants", aDependants);

                if (aDependants.length > 0) {
                    const oFirst = aDependants[0];
                    oLocalModel.setProperty("/outstationRecord/DEPNAME", oFirst.DEPNAME || "");
                    oLocalModel.setProperty("/outstationRecord/RELATIONTYPE", this._normalizeRelation(oFirst.RELATIONTYPE));
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_GetMedSet:", oErr);
            }
        },

        onSelectDependant: function (oEvent) {
            const oItem = oEvent.getParameter("selectedItem");
            const oLocalModel = this.getView().getModel("outstation");
            if (!oLocalModel) {
                return;
            }

            const oDependant = oItem && oItem.getBindingContext("outstation")
                ? oItem.getBindingContext("outstation").getObject()
                : null;

            oLocalModel.setProperty("/outstationRecord/DEPNAME", oDependant ? (oDependant.DEPNAME || "") : "");
            oLocalModel.setProperty(
                "/outstationRecord/RELATIONTYPE",
                oDependant ? this._normalizeRelation(oDependant.RELATIONTYPE) : ""
            );
        },

        _setDialogValues: function (oData) {
            const oRecord = oData || {};
            const oCombo = this._byId("cboDependantSelect");
            const oInput = this._byId("inpDependantName");
            const oSelect = this._byId("selRelation");

            if (oCombo && oCombo.setSelectedKey) {
                oCombo.setSelectedKey(oRecord.dependantName || "");
            }
            if (oInput && oInput.setValue) {
                oInput.setValue(oRecord.dependantName || "");
            }
            if (oSelect && oSelect.setSelectedKey) {
                oSelect.setSelectedKey(oRecord.relation || "Self");
            }

            this._byId("inpPlace")?.setValue(oRecord.place || "");
            this._byId("dpFromDate")?.setValue(oRecord.fromDate || "");
            this._byId("dpToDate")?.setValue(oRecord.toDate || "");
            this._byId("txtPurposeOfVisit")?.setValue(oRecord.purposeOfVisit || "");
        },

        _openOutstationDialog: function (oData, bIsEdit, sEditPath) {
            const oView = this.getView();
            const that = this;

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
            if (oContext) {
                this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath());
            }
        },

        onSaveOutstation: function () {
            const oCombo = this._byId("cboDependantSelect");
            const oInput = this._byId("inpDependantName");
            const oSelect = this._byId("selRelation");

            const sName = (
                (oCombo && oCombo.getSelectedKey && oCombo.getSelectedKey()) ||
                (oInput && oInput.getValue && oInput.getValue()) ||
                ""
            ).trim();

            const sRelation = (oSelect && oSelect.getSelectedKey && oSelect.getSelectedKey()) || "Self";
            const sPlace = (this._byId("inpPlace")?.getValue() || "").trim();
            const sFromDate = this._byId("dpFromDate")?.getValue() || "";
            const sToDate = this._byId("dpToDate")?.getValue() || "";
            const sPurpose = (this._byId("txtPurposeOfVisit")?.getValue() || "").trim();

            if (!sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageBox.error("Please fill all required fields.");
                return;
            }

            const oFromDate = new Date(sFromDate);
            const oToDate = new Date(sToDate);

            if (!isNaN(oFromDate.getTime()) && !isNaN(oToDate.getTime()) && oToDate < oFromDate) {
                MessageBox.error("To Date cannot be before From Date.");
                return;
            }

            const oEmpModel = this.getView().getModel("empModel");
            const sCurrentEmail = (oEmpModel.getProperty("/currentEmail") || DEFAULT_EMAIL).toLowerCase();
            const mEntry = {
                dependantName: sName,
                relation: sRelation,
                place: sPlace,
                fromDate: sFromDate,
                toDate: sToDate,
                purposeOfVisit: sPurpose,
                email: sCurrentEmail
            };

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oEmpModel.getProperty(this._sEditPath) || {};
                oEmpModel.setProperty(this._sEditPath, Object.assign({}, oExisting, mEntry));
                MessageBox.success("Out of station record updated.");
            } else {
                const aRecords = oEmpModel.getProperty("/allOutstationRecords") || [];
                aRecords.push(Object.assign({ id: Date.now().toString() }, mEntry));
                oEmpModel.setProperty("/allOutstationRecords", aRecords);
                MessageBox.success("Out of station record saved.");
            }

            this._applyUserFilterToTable();
            this.onCancelOutstation();
        },

        onCancelOutstation: function () {
            this._setDialogValues(null);
            this._byId("addOutstationDialog")?.close();
        }
    });
});